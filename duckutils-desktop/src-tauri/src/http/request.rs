use std::collections::HashMap;

use base64::{Engine, engine::general_purpose::STANDARD};
use serde::Deserialize;
use serde_json::Value;

use super::{Api, Body, HttpResponsePayload, lower_headers};
use crate::error::CommandResult;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HttpRequestPayload {
    pub request_id: String,
    pub method: String,
    pub url: String,
    #[serde(default)]
    pub headers: HashMap<String, String>,
    #[serde(default)]
    pub params: HashMap<String, Value>,
    /// The JSON body. An absent one is not the same as `null`, but the app never sends a bare `null`.
    #[serde(default)]
    pub data: Option<Value>,
    #[serde(default)]
    pub response_type: ResponseType,
}

#[derive(Debug, Default, Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ResponseType {
    #[default]
    Json,
    Blob,
}

/// Query values as text; a `null` is left out.
fn query(params: &HashMap<String, Value>) -> Vec<(&str, String)> {
    params
        .iter()
        .filter_map(|(name, value)| match value {
            Value::Null => None,
            Value::String(text) => Some((name.as_str(), text.clone())),
            other => Some((name.as_str(), other.to_string())),
        })
        .collect()
}

pub(super) async fn read_response(
    response: reqwest::Response,
    response_type: ResponseType,
) -> CommandResult<HttpResponsePayload> {
    let status = response.status().as_u16();
    let headers = lower_headers(&response);
    let bytes = response.bytes().await?;
    let body = match response_type {
        ResponseType::Blob => Body::Bytes {
            base64: STANDARD.encode(&bytes),
        },
        ResponseType::Json => match serde_json::from_slice(&bytes) {
            Ok(value) => Body::Json { value },
            Err(_) => Body::Text {
                value: String::from_utf8_lossy(&bytes).into_owned(),
            },
        },
    };
    Ok(HttpResponsePayload { status, headers, body })
}

impl Api {
    pub async fn request(&self, payload: HttpRequestPayload) -> CommandResult<HttpResponsePayload> {
        let work = async {
            let mut call = self.call(&payload.method, &payload.url, &payload.headers)?;
            let params = query(&payload.params);
            if !params.is_empty() {
                call = call.query(&params);
            }
            if let Some(data) = &payload.data {
                call = call.json(data);
            }
            read_response(call.send().await?, payload.response_type).await
        };
        self.cancels.run(&payload.request_id, work).await
    }
}
