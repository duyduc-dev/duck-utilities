use std::sync::Arc;

use serde::Deserialize;
use tauri::{
    State, Webview,
    ipc::{InvokeBody, JavaScriptChannelId, Request},
};

use crate::{
    error::{CommandError, CommandResult},
    http::{
        Api, HttpRequestPayload, HttpResponsePayload, HttpStreamPayload, HttpStreamResultPayload, HttpUploadPayload,
        Staging,
    },
};

/// A payload with the channel its progress or chunks go to.
#[derive(Deserialize)]
pub struct WithProgress {
    #[serde(flatten)]
    payload: HttpUploadPayload,
    #[serde(rename = "onProgress")]
    on_progress: JavaScriptChannelId,
}

#[derive(Deserialize)]
pub struct WithChunks {
    #[serde(flatten)]
    payload: HttpStreamPayload,
    #[serde(rename = "onChunk")]
    on_chunk: JavaScriptChannelId,
}

#[tauri::command]
pub async fn http_request(api: State<'_, Api>, request: HttpRequestPayload) -> CommandResult<HttpResponsePayload> {
    api.request(request).await
}

#[tauri::command]
pub async fn http_upload(
    webview: Webview,
    api: State<'_, Api>,
    staging: State<'_, Arc<Staging>>,
    request: WithProgress,
) -> CommandResult<HttpResponsePayload> {
    let channel = request.on_progress.channel_on(webview);
    api.upload(&staging, request.payload, move |progress| {
        let _ = channel.send(progress);
    })
    .await
}

#[tauri::command]
pub async fn http_stream(
    webview: Webview,
    api: State<'_, Api>,
    request: WithChunks,
) -> CommandResult<HttpStreamResultPayload> {
    let channel = request.on_chunk.channel_on::<_, String>(webview);
    api.stream(request.payload, move |chunk| channel.send(chunk).is_ok())
        .await
}

#[tauri::command]
pub fn http_cancel(api: State<'_, Api>, request_id: String) {
    api.cancels.cancel(&request_id);
}

/// One raw piece of a file to upload; its id is in the `x-upload-id` header.
#[tauri::command]
pub async fn upload_stage(staging: State<'_, Arc<Staging>>, request: Request<'_>) -> CommandResult<()> {
    let id = request
        .headers()
        .get("x-upload-id")
        .and_then(|value| value.to_str().ok())
        .ok_or_else(|| CommandError::internal("x-upload-id is missing"))?;
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err(CommandError::internal("the body must be raw bytes"));
    };
    staging.append(id, bytes).await
}

#[tauri::command]
pub async fn upload_discard(staging: State<'_, Arc<Staging>>, upload_id: String) -> CommandResult<()> {
    staging.discard(&upload_id).await;
    Ok(())
}
