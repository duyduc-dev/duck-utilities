//! The calls to the API. Nothing here knows about Tauri, so it is tested against a local server.
//! No header, body or URL is logged.

mod cancel;
mod request;
mod stream;
mod upload;
mod utf8;

#[cfg(test)]
mod tests;

use std::{collections::HashMap, time::Duration};

use reqwest::{Method, RequestBuilder, Url};
use serde::Serialize;

pub use cancel::Cancels;
pub use request::HttpRequestPayload;
pub use stream::{HttpStreamPayload, HttpStreamResultPayload};
pub use upload::{HttpUploadPayload, Staging};

use crate::error::{CommandError, CommandResult};

/// What `http_request` and `http_upload` answer, for any status.
#[derive(Debug, Serialize)]
pub struct HttpResponsePayload {
    pub status: u16,
    pub headers: HashMap<String, String>,
    pub body: Body,
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum Body {
    Json { value: serde_json::Value },
    Text { value: String },
    Bytes { base64: String },
}

pub struct Api {
    client: reqwest::Client,
    base: String,
    pub cancels: Cancels,
}

impl Api {
    pub fn new(base: &str) -> CommandResult<Self> {
        // no cookie store (the feature is off) and no read timeout: a stream may be quiet for minutes
        let client = reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(20))
            .build()?;
        Ok(Self {
            client,
            base: base.trim_end_matches('/').to_string(),
            cancels: Cancels::default(),
        })
    }

    /// The call to `base + path`; a path that would leave the API's origin is refused.
    fn call(&self, method: &str, path: &str, headers: &HashMap<String, String>) -> CommandResult<RequestBuilder> {
        let method = match method {
            "GET" => Method::GET,
            "POST" => Method::POST,
            "PUT" => Method::PUT,
            "PATCH" => Method::PATCH,
            "DELETE" => Method::DELETE,
            other => return Err(CommandError::internal(format!("unknown method {other}"))),
        };
        if !path.starts_with('/') {
            return Err(CommandError::internal("url must be a path that starts with /"));
        }
        let base = Url::parse(&self.base).map_err(CommandError::internal)?;
        let url = Url::parse(&format!("{}{path}", self.base)).map_err(CommandError::internal)?;
        if url.origin() != base.origin() {
            return Err(CommandError::internal("url leaves the API"));
        }
        let mut builder = self.client.request(method, url);
        for (name, value) in headers {
            builder = builder.header(name, value);
        }
        Ok(builder)
    }
}

fn lower_headers(response: &reqwest::Response) -> HashMap<String, String> {
    let mut headers: HashMap<String, String> = HashMap::new();
    for (name, value) in response.headers() {
        // names are lower case already; a repeated one is joined, as a browser does
        let value = String::from_utf8_lossy(value.as_bytes());
        headers
            .entry(name.as_str().to_string())
            .and_modify(|all| {
                all.push_str(", ");
                all.push_str(&value);
            })
            .or_insert_with(|| value.into_owned());
    }
    headers
}
