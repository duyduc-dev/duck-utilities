//! The HTTP side: sign in, models, conversations, the reply stream and tool results.

use std::collections::VecDeque;
use std::sync::Mutex;
use std::time::Duration;

use anyhow::{anyhow, bail, Context, Result};
use reqwest::{Method, RequestBuilder, Response, StatusCode};
use serde::Deserialize;
use serde_json::{json, Value};
use url::Url;

use crate::events::Event;
use crate::sse::SseParser;

const REQUEST_TIMEOUT: Duration = Duration::from_secs(30);
const CONNECT_TIMEOUT: Duration = Duration::from_secs(10);
/// The longest result the backend takes for one tool call, in characters.
const MAX_RESULT_CHARACTERS: usize = 100_000;

/// The address of the backend API, checked: no credentials in it, and TLS except for this machine.
pub fn api_url(raw: &str) -> Result<String> {
    let url = Url::parse(raw).context("The API URL is not a valid URL")?;
    if !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
    {
        bail!("The API URL must not contain credentials, a query or a fragment");
    }
    let is_local = matches!(url.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"));
    if url.scheme() != "https" && !(url.scheme() == "http" && is_local) {
        bail!("HTTPS is required except for localhost");
    }
    Ok(raw.trim_end_matches('/').to_owned())
}

/// An id that goes into a URL path: ids are UUIDs, so anything else is refused.
fn path_id<'a>(id: &'a str, what: &str) -> Result<&'a str> {
    if id.is_empty() || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
        bail!("Invalid {what}");
    }
    Ok(id)
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct Model {
    pub id: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub note: Option<String>,
    /// The list is ordered by strength, so the default need not come first.
    #[serde(default, rename = "isDefault")]
    pub is_default: bool,
}

/// Conversation text in the order returned by the backend.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct Conversation {
    pub id: String,
    pub title: String,
    pub messages: Vec<ConversationMessage>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct ConversationMessage {
    pub role: MessageRole,
    pub content: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MessageRole {
    User,
    Assistant,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ToolStatus {
    Ok,
    Error,
    Denied,
}

/// What a tool that ran on this machine gives back to the server.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ToolResult {
    pub call_id: String,
    pub status: ToolStatus,
    pub content: String,
}

impl ToolResult {
    /// A result; a content longer than the server takes is cut, and says so.
    pub fn new(call_id: impl Into<String>, status: ToolStatus, content: impl Into<String>) -> Self {
        let mut content: String = content.into();
        if content.chars().count() > MAX_RESULT_CHARACTERS {
            let notice = "\n[Cut: the result was too long.]";
            let keep = MAX_RESULT_CHARACTERS - notice.chars().count();
            content = content.chars().take(keep).collect::<String>() + notice;
        }
        Self {
            call_id: call_id.into(),
            status,
            content,
        }
    }
}

#[derive(Default)]
struct Tokens {
    access: String,
    refresh: Option<String>,
}

/// A signed-in (or about to sign in) connection to the backend. Tokens live in memory only.
pub struct Client {
    http: reqwest::Client,
    base: String,
    tokens: Mutex<Tokens>,
}

impl Client {
    pub fn new(api_url_raw: &str) -> Result<Self> {
        let http = reqwest::Client::builder()
            .connect_timeout(CONNECT_TIMEOUT)
            // a redirect would send the token somewhere else
            .redirect(reqwest::redirect::Policy::none())
            .build()?;
        Ok(Self {
            http,
            base: api_url(api_url_raw)?,
            tokens: Mutex::new(Tokens::default()),
        })
    }

    pub async fn login(&self, email: &str, password: &str) -> Result<()> {
        let response = self
            .http
            .post(format!("{}/auth/login", self.base))
            .timeout(REQUEST_TIMEOUT)
            .json(&json!({ "email": email, "password": password }))
            .send()
            .await?;
        self.store_tokens(&data(response).await?)
    }

    pub async fn models(&self) -> Result<Vec<Model>> {
        let data = data(self.send(Method::GET, "/v1/models", None, true).await?).await?;
        serde_json::from_value(data).context("The model list is not in the expected form")
    }

    pub async fn create_conversation(&self) -> Result<String> {
        let data = data(
            self.send(Method::POST, "/v1/conversations", None, true)
                .await?,
        )
        .await?;
        let id = data
            .get("id")
            .and_then(Value::as_str)
            .context("The conversation has no id")?;
        Ok(path_id(id, "conversation id")?.to_owned())
    }

    /// Loads a conversation belonging to the signed-in user.
    pub async fn conversation(&self, id: &str) -> Result<Conversation> {
        let path = format!("/v1/conversations/{}", path_id(id, "conversation id")?);
        let data = data(self.send(Method::GET, &path, None, true).await?).await?;
        serde_json::from_value(data).context("The conversation is not in the expected form")
    }

    /// Downloads an attachment from this backend, with a limit even when its advertised size is wrong.
    pub async fn download_attachment(&self, id: &str, max_bytes: usize) -> Result<Vec<u8>> {
        let path = format!(
            "/v1/conversation-attachments/{}",
            path_id(id, "attachment id")?
        );
        let mut response = ok(self.send(Method::GET, &path, None, true).await?).await?;
        if response
            .content_length()
            .is_some_and(|size| size > max_bytes as u64)
        {
            bail!("The attachment is too large");
        }
        let mut content = Vec::new();
        while let Some(chunk) = response.chunk().await? {
            if chunk.len() > max_bytes.saturating_sub(content.len()) {
                bail!("The attachment is too large");
            }
            content.extend_from_slice(&chunk);
        }
        Ok(content)
    }

    /// Saves the message and starts the reply. `client_tools` are the tools this machine offers to run.
    pub async fn send_message(
        &self,
        conversation: &str,
        model: &str,
        content: &str,
        client_tools: &[&str],
    ) -> Result<EventStream> {
        let path = format!(
            "/v1/conversations/{}/messages",
            path_id(conversation, "conversation id")?
        );
        let body = json!({ "content": content, "modelId": model, "clientTools": client_tools });
        let response = self.send(Method::POST, &path, Some(body), false).await?;
        Ok(EventStream::new(ok(response).await?))
    }

    pub async fn submit_tool_result(
        &self,
        conversation: &str,
        message_id: &str,
        result: &ToolResult,
    ) -> Result<()> {
        let path = format!(
            "/v1/conversations/{}/messages/{}/tool-results",
            path_id(conversation, "conversation id")?,
            path_id(message_id, "message id")?
        );
        let status = match result.status {
            ToolStatus::Ok => "ok",
            ToolStatus::Error => "error",
            ToolStatus::Denied => "denied",
        };
        let body = json!({ "callId": result.call_id, "status": status, "content": result.content });
        ok(self.send(Method::POST, &path, Some(body), true).await?).await?;
        Ok(())
    }

    fn store_tokens(&self, data: &Value) -> Result<()> {
        let access = data
            .get("accessToken")
            .and_then(Value::as_str)
            .context("The server sent no access token")?;
        let refresh = data
            .get("refreshToken")
            .and_then(Value::as_str)
            .map(str::to_owned);
        let mut tokens = self.tokens.lock().unwrap_or_else(|e| e.into_inner());
        tokens.access = access.to_owned();
        if refresh.is_some() {
            tokens.refresh = refresh;
        }
        Ok(())
    }

    fn request(
        &self,
        method: Method,
        path: &str,
        body: &Option<Value>,
        timeout: bool,
    ) -> RequestBuilder {
        let token = self
            .tokens
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .access
            .clone();
        let mut request = self
            .http
            .request(method, format!("{}{}", self.base, path))
            .bearer_auth(token);
        if timeout {
            request = request.timeout(REQUEST_TIMEOUT);
        }
        if let Some(body) = body {
            request = request.json(body);
        }
        request
    }

    /// Sends an authorized request. A 401 gets one token refresh and one more try: the server did not act on it.
    async fn send(
        &self,
        method: Method,
        path: &str,
        body: Option<Value>,
        timeout: bool,
    ) -> Result<Response> {
        let response = self
            .request(method.clone(), path, &body, timeout)
            .send()
            .await?;
        if response.status() != StatusCode::UNAUTHORIZED || !self.refresh().await? {
            return Ok(response);
        }
        Ok(self.request(method, path, &body, timeout).send().await?)
    }

    /// Exchanges the refresh token for new tokens. False when there is no refresh token or the server refuses it.
    async fn refresh(&self) -> Result<bool> {
        let Some(refresh) = self
            .tokens
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .refresh
            .clone()
        else {
            return Ok(false);
        };
        let response = self
            .http
            .post(format!("{}/auth/refresh", self.base))
            .timeout(REQUEST_TIMEOUT)
            .json(&json!({ "refreshToken": refresh }))
            .send()
            .await?;
        if !response.status().is_success() {
            return Ok(false);
        }
        self.store_tokens(&data(response).await?)?;
        Ok(true)
    }
}

/// The reason of a failed response: the server's own message when it sent one. Never the request.
async fn failure(response: Response) -> anyhow::Error {
    let status = response.status();
    let message = response
        .json::<Value>()
        .await
        .ok()
        .and_then(|body| {
            body.get("message")
                .and_then(Value::as_str)
                .map(str::to_owned)
        })
        .filter(|message| !message.is_empty());
    match message {
        Some(message) => anyhow!("The server answered {status}: {message}"),
        None => anyhow!("The server answered {status}"),
    }
}

async fn ok(response: Response) -> Result<Response> {
    if response.status().is_success() {
        Ok(response)
    } else {
        Err(failure(response).await)
    }
}

/// The `data` of the server's `{status, data, message}` envelope.
async fn data(response: Response) -> Result<Value> {
    let body: Value = ok(response)
        .await?
        .json()
        .await
        .context("The server answer is not JSON")?;
    body.get("data")
        .cloned()
        .context("The server answer has no data")
}

/// The events of one reply, read as they arrive.
pub struct EventStream {
    response: Response,
    parser: SseParser,
    ready: VecDeque<Event>,
}

impl EventStream {
    fn new(response: Response) -> Self {
        Self {
            response,
            parser: SseParser::default(),
            ready: VecDeque::new(),
        }
    }

    /// The next event; `None` when the server closed the stream.
    pub async fn next(&mut self) -> Result<Option<Event>> {
        loop {
            if let Some(event) = self.ready.pop_front() {
                return Ok(Some(event));
            }
            let Some(chunk) = self.response.chunk().await? else {
                return Ok(None);
            };
            for raw in self.parser.push(&chunk).map_err(|e| anyhow!(e))? {
                let event = Event::parse(&raw.name, &raw.data)
                    .with_context(|| format!("The server sent a malformed '{}' event", raw.name))?;
                self.ready.push_back(event);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_api_url_needs_tls_except_on_this_machine() {
        assert!(api_url("http://example.com/api").is_err());
        assert!(api_url("http://localhost.evil.com/api").is_err());
        assert!(api_url("https://x:y@example.com/api").is_err());
        assert!(api_url("https://example.com/api?token=1").is_err());
        assert!(api_url("not a url").is_err());
        assert_eq!(
            api_url("http://localhost:8080/api/").unwrap(),
            "http://localhost:8080/api"
        );
        assert!(api_url("http://127.0.0.1:8080/api").is_ok());
        assert!(api_url("http://[::1]:8080/api").is_ok());
        assert!(api_url("https://example.com/api").is_ok());
    }

    #[test]
    fn ids_that_go_into_a_path_cannot_carry_separators() {
        assert!(path_id("0b7e-4A", "id").is_ok());
        assert!(path_id("", "id").is_err());
        assert!(path_id("../x", "id").is_err());
        assert!(path_id("a?b=1", "id").is_err());
    }

    #[test]
    fn a_result_longer_than_the_server_takes_is_cut_and_says_so() {
        let long = "é".repeat(MAX_RESULT_CHARACTERS + 50);
        let result = ToolResult::new("c", ToolStatus::Ok, long);

        assert_eq!(result.content.chars().count(), MAX_RESULT_CHARACTERS);
        assert!(result.content.ends_with("[Cut: the result was too long.]"));
        assert_eq!(
            ToolResult::new("c", ToolStatus::Ok, "short").content,
            "short"
        );
    }
}
