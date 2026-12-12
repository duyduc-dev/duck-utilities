#[allow(dead_code)]
mod figures;
mod input;
mod messages {
    pub mod markdown;
    #[allow(dead_code)]
    pub mod markdown_enhanced;
}
mod tools;
mod ui;

use anyhow::{anyhow, bail, Context, Result};
use clap::Parser;
use reqwest::blocking::{Client, Response};
use serde_json::{json, Value};
use std::io::{self, BufRead, Write};
use std::path::PathBuf;
use std::time::Duration;
use url::Url;

#[derive(Parser)]
#[command(version, about = "Duckutils coding assistant")]
struct Args {
    /// Duckutils backend API URL (HTTPS required except on localhost)
    #[arg(long, default_value = "http://localhost:8080/api")]
    api_url: String,
    /// Resume an existing conversation
    #[arg(long)]
    conversation: Option<String>,
    /// Model ID; defaults to the first available model
    #[arg(long)]
    model: Option<String>,
    /// Workspace accessible to local tools
    #[arg(long, default_value = ".")]
    workspace: PathBuf,
}

fn api_url(raw: &str) -> Result<String> {
    let url = Url::parse(raw)?;
    if !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
    {
        bail!("API URL must not contain credentials, query, or fragment");
    }
    let local = matches!(url.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"));
    if url.scheme() != "https" && !(url.scheme() == "http" && local) {
        bail!("HTTPS is required except for localhost");
    }
    Ok(raw.trim_end_matches('/').to_owned())
}

fn data(response: Response) -> Result<Value> {
    let response = response.error_for_status()?;
    response
        .json::<Value>()?
        .get("data")
        .cloned()
        .context("Missing data in API response")
}

fn id(value: &Value) -> Result<&str> {
    value
        .get("id")
        .and_then(Value::as_str)
        .context("Missing id in API response")
}

fn input(prompt: &str) -> Result<String> {
    loop {
        print!("{prompt}");
        io::stdout().flush()?;
        let mut bytes = Vec::new();
        if io::stdin().lock().read_until(b'\n', &mut bytes)? == 0 {
            return Ok("/quit".into());
        }
        match String::from_utf8(bytes) {
            Ok(text) => return Ok(text.trim().to_string()),
            Err(_) => eprintln!("Input was not valid UTF-8. Please try again; check your terminal encoding if this continues."),
        }
    }
}

struct StreamContext<'a> {
    client: &'a Client,
    base: &'a str,
    token: &'a str,
    conversation: &'a str,
    model: &'a str,
    workspace: &'a std::path::Path,
}

fn stream(context: &StreamContext<'_>, message: &str, ui: &mut ui::Ui) -> Result<()> {
    let StreamContext {
        client,
        base,
        token,
        conversation,
        model,
        workspace,
    } = *context;
    let response = client.post(format!("{base}/v1/conversations/{conversation}/messages"))
        .bearer_auth(token).header("Accept", "text/event-stream")
        .json(&json!({"content":message,"modelId":model,"clientTools":["read_file","list_files","edit_file"]}))
        .send()?.error_for_status()?;
    let mut event = String::new();
    let mut payload = Vec::new();
    let mut assistant_id = String::new();
    let mut complete = false;
    let mut calls = std::collections::HashSet::new();
    for line in io::BufReader::new(response).lines() {
        let line = line?;
        if line.is_empty() {
            if !payload.is_empty() {
                let value: Value = serde_json::from_str(&payload.join("\n"))?;
                match event.as_str() {
                    "message_started" => {
                        assistant_id = value["assistantMessageId"]
                            .as_str()
                            .unwrap_or("")
                            .to_string()
                    }
                    "delta" => ui.delta(value["text"].as_str().unwrap_or(""))?,
                    "tool_call" => {
                        ui.flush()?;
                        eprintln!(
                            "\n[server tool: {}]",
                            ui::safe_text(value["tool"].as_str().unwrap_or("unknown"))
                        );
                    }
                    "question" => {
                        ui.flush()?;
                        eprintln!(
                            "\n{}",
                            ui::safe_text(value["question"].as_str().unwrap_or(""))
                        );
                    }
                    "client_tool_call" => {
                        ui.flush()?;
                        if assistant_id.is_empty()
                            || !assistant_id
                                .chars()
                                .all(|c| c.is_ascii_alphanumeric() || c == '-')
                        {
                            bail!("Invalid assistant message ID");
                        }
                        let call_id = value["callId"]
                            .as_str()
                            .filter(|s| !s.is_empty())
                            .context("Missing tool call ID")?;
                        if !calls.insert(call_id.to_owned()) {
                            bail!("Duplicate tool call ID");
                        }
                        let result = tools::execute(workspace, &value);
                        let endpoint = format!("{base}/v1/conversations/{conversation}/messages/{assistant_id}/tool-results");
                        client
                            .post(endpoint)
                            .bearer_auth(token)
                            .json(&result)
                            .send()?
                            .error_for_status()?;
                    }
                    "error" => bail!("{}", value["message"].as_str().unwrap_or("stream error")),
                    "completed" => complete = true,
                    _ => (),
                }
            }
            event.clear();
            payload.clear();
        } else if let Some(value) = line.strip_prefix("event:") {
            event = value.trim_start().into();
        } else if let Some(value) = line.strip_prefix("data:") {
            payload.push(value.strip_prefix(' ').unwrap_or(value).to_string());
        }
    }
    println!();
    if !complete {
        bail!("Stream ended before completion");
    }
    Ok(())
}

fn run() -> Result<()> {
    let args = Args::parse();
    let base = api_url(&args.api_url)?;
    let workspace = args
        .workspace
        .canonicalize()
        .context("Cannot access workspace")?;
    if !workspace.is_dir() {
        bail!("Workspace must be a directory");
    }
    let client = Client::builder()
        .connect_timeout(Duration::from_secs(10))
        .redirect(reqwest::redirect::Policy::none())
        .build()?;
    println!("Duckutils CLI · workspace {}", workspace.display());
    println!("Files sent to the assistant may be shared with the configured model provider. Approved commands run with your user permissions and are not sandboxed.");
    let email = input("Email: ")?;
    let password = rpassword::prompt_password("Password: ")?;
    let tokens = data(
        client
            .post(format!("{base}/auth/login"))
            .json(&json!({"email":email,"password":password}))
            .send()?,
    )?;
    let token = tokens["accessToken"]
        .as_str()
        .context("Missing access token")?;
    let model = match args.model {
        Some(model) => model,
        None => {
            let models = data(
                client
                    .get(format!("{base}/v1/models"))
                    .bearer_auth(token)
                    .send()?,
            )?;
            id(models
                .as_array()
                .and_then(|a| a.first())
                .context("No models available")?)?
            .to_string()
        }
    };
    let conversation = match args.conversation {
        Some(value) => value,
        None => id(&data(
            client
                .post(format!("{base}/v1/conversations"))
                .bearer_auth(token)
                .send()?,
        )?)?
        .to_string(),
    };
    // IDs are inserted in URL paths; reject any separators or query syntax.
    if conversation.is_empty()
        || !conversation
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-')
    {
        return Err(anyhow!("Invalid conversation ID"));
    }
    println!(
        "Model: {} · Conversation: {conversation}\nType /help for commands.",
        ui::safe_text(&model)
    );
    let mut ui = ui::Ui::new()?;
    let stream_context = StreamContext {
        client: &client,
        base: &base,
        token,
        conversation: &conversation,
        model: &model,
        workspace: &workspace,
    };
    loop {
        let message = ui.read_message()?;
        match input::parse_slash_command(&message) {
            ("quit" | "exit", "") => break,
            ("help", "") => {
                println!("/help  Show commands\n/quit  Exit\nUse Up/Down for input history in an interactive terminal.");
                continue;
            }
            _ => {}
        }
        if message.is_empty() {
            continue;
        }
        ui.begin()?;
        let result = stream(&stream_context, &message, &mut ui);
        ui.flush()?;
        if let Err(error) = result {
            eprintln!("\nError: {}", ui::safe_text(&format!("{error:#}")));
        }
    }
    Ok(())
}

fn main() {
    if let Err(error) = run() {
        eprintln!("Error: {error:#}");
        std::process::exit(1);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn url_requires_tls_for_remote_hosts() {
        assert!(api_url("http://example.com/api").is_err());
        assert!(api_url("http://localhost:8080/api").is_ok());
        assert!(api_url("https://example.com/api").is_ok());
        assert!(api_url("https://x:y@example.com/api").is_err());
    }
}
