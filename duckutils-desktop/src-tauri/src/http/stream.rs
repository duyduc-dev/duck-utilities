use std::collections::HashMap;

use reqwest::header::{ACCEPT, ACCEPT_ENCODING};
use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::{Api, utf8::Utf8Chunker};
use crate::error::CommandResult;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HttpStreamPayload {
    pub request_id: String,
    pub method: String,
    pub url: String,
    #[serde(default)]
    pub headers: HashMap<String, String>,
    #[serde(default)]
    pub data: Option<Value>,
}

#[derive(Debug, Serialize)]
pub struct HttpStreamResultPayload {
    pub status: u16,
    pub ok: bool,
    pub data: Value,
    /// How many chunks were sent: the answer can reach the webview before the last of them.
    pub chunks: u64,
}

impl Api {
    /// Hands each piece of text to `on_chunk` as soon as it arrives. `on_chunk` says false when nobody
    /// listens any more, which ends the call.
    pub async fn stream(
        &self,
        payload: HttpStreamPayload,
        mut on_chunk: impl FnMut(String) -> bool,
    ) -> CommandResult<HttpStreamResultPayload> {
        let work = async {
            let mut call = self
                .call(&payload.method, &payload.url, &payload.headers)?
                // a compressed stream would be held back until a block is full
                .header(ACCEPT_ENCODING, "identity");
            if !payload
                .headers
                .keys()
                .any(|name| name.eq_ignore_ascii_case(ACCEPT.as_str()))
            {
                call = call.header(ACCEPT, "text/event-stream");
            }
            if let Some(data) = &payload.data {
                call = call.json(data);
            }
            let mut response = call.send().await?;
            let status = response.status();
            let mut result = HttpStreamResultPayload {
                status: status.as_u16(),
                ok: status.is_success(),
                data: Value::Null,
                chunks: 0,
            };
            if !result.ok {
                result.data = serde_json::from_slice(&response.bytes().await?).unwrap_or(Value::Null);
                return Ok(result);
            }
            let mut chunker = Utf8Chunker::default();
            let mut send = |text: String, sent: &mut u64| {
                if text.is_empty() {
                    return true;
                }
                *sent += 1;
                on_chunk(text)
            };
            while let Some(bytes) = response.chunk().await? {
                if !send(chunker.push(&bytes), &mut result.chunks) {
                    return Ok(result);
                }
            }
            send(chunker.finish(), &mut result.chunks);
            Ok(result)
        };
        self.cancels.run(&payload.request_id, work).await
    }
}
