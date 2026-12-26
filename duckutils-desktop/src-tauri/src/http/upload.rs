//! Multipart uploads. A file comes from the webview in raw pieces that are written to disk, then streamed
//! from there, so a big one is never held whole (and never as base64) in memory.

use std::{
    collections::HashMap,
    io::Cursor,
    path::PathBuf,
    sync::{
        Arc,
        atomic::{AtomicU64, Ordering},
    },
};

use base64::{Engine, engine::general_purpose::STANDARD};
use futures_util::StreamExt;
use reqwest::multipart::{Form, Part};
use serde::{Deserialize, Serialize};
use tokio::io::{AsyncRead, AsyncWriteExt};
use tokio_util::io::ReaderStream;

use super::{Api, HttpResponsePayload, request::ResponseType, request::read_response};
use crate::error::{CommandError, CommandResult};

const PIECE: usize = 64 * 1024;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HttpUploadPayload {
    pub request_id: String,
    pub method: String,
    pub url: String,
    #[serde(default)]
    pub headers: HashMap<String, String>,
    pub parts: Vec<UploadPart>,
}

#[derive(Debug, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase", rename_all_fields = "camelCase")]
pub enum UploadPart {
    Text {
        name: String,
        value: String,
    },
    Bytes {
        name: String,
        filename: String,
        content_type: String,
        base64: String,
    },
    /// Sent before with `upload_stage`.
    Staged {
        name: String,
        filename: String,
        content_type: String,
        upload_id: String,
    },
}

#[derive(Debug, Clone, Copy, Serialize)]
pub struct Progress {
    pub loaded: u64,
    pub total: u64,
}

/// The folder the pieces of files wait in until they are uploaded.
pub struct Staging(PathBuf);

impl Staging {
    /// Also removes what an earlier run left behind.
    pub fn new(folder: PathBuf) -> Self {
        let _ = std::fs::remove_dir_all(&folder);
        Self(folder)
    }

    fn path(&self, id: &str) -> CommandResult<PathBuf> {
        let plain = !id.is_empty() && id.len() <= 64 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-');
        if !plain {
            return Err(CommandError::internal("bad upload id"));
        }
        Ok(self.0.join(id))
    }

    pub async fn append(&self, id: &str, bytes: &[u8]) -> CommandResult<()> {
        let path = self.path(id)?;
        tokio::fs::create_dir_all(&self.0)
            .await
            .map_err(CommandError::internal)?;
        let mut file = tokio::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(path)
            .await
            .map_err(CommandError::internal)?;
        file.write_all(bytes).await.map_err(CommandError::internal)?;
        file.flush().await.map_err(CommandError::internal)
    }

    pub async fn discard(&self, id: &str) {
        if let Ok(path) = self.path(id) {
            let _ = tokio::fs::remove_file(path).await;
        }
    }
}

type Reader = Box<dyn AsyncRead + Send + Sync + Unpin>;

enum Source {
    Text(String),
    File {
        reader: Reader,
        size: u64,
        filename: String,
        content_type: String,
    },
}

async fn open(staging: &Staging, part: &UploadPart) -> CommandResult<(String, Source)> {
    Ok(match part {
        UploadPart::Text { name, value } => (name.clone(), Source::Text(value.clone())),
        UploadPart::Bytes {
            name,
            filename,
            content_type,
            base64,
        } => {
            let bytes = STANDARD.decode(base64).map_err(CommandError::internal)?;
            let size = bytes.len() as u64;
            let reader: Reader = Box::new(Cursor::new(bytes));
            let (filename, content_type) = (filename.clone(), content_type.clone());
            (
                name.clone(),
                Source::File {
                    reader,
                    size,
                    filename,
                    content_type,
                },
            )
        }
        UploadPart::Staged {
            name,
            filename,
            content_type,
            upload_id,
        } => {
            let file = tokio::fs::File::open(staging.path(upload_id)?)
                .await
                .map_err(CommandError::internal)?;
            let size = file.metadata().await.map_err(CommandError::internal)?.len();
            let reader: Reader = Box::new(file);
            let (filename, content_type) = (filename.clone(), content_type.clone());
            (
                name.clone(),
                Source::File {
                    reader,
                    size,
                    filename,
                    content_type,
                },
            )
        }
    })
}

/// The multipart body. Progress counts the bytes of the files and texts as they leave.
async fn form(
    staging: &Staging,
    parts: &[UploadPart],
    on_progress: impl Fn(Progress) + Send + Sync + 'static,
) -> CommandResult<Form> {
    let mut sources = Vec::with_capacity(parts.len());
    for part in parts {
        sources.push(open(staging, part).await?);
    }
    let total = sources
        .iter()
        .map(|(_, source)| match source {
            Source::Text(value) => value.len() as u64,
            Source::File { size, .. } => *size,
        })
        .sum();
    let loaded = Arc::new(AtomicU64::new(0));
    let on_progress = Arc::new(on_progress);
    let mut form = Form::new();
    for (name, source) in sources {
        form = match source {
            Source::Text(value) => {
                loaded.fetch_add(value.len() as u64, Ordering::Relaxed);
                form.text(name, value)
            }
            Source::File {
                reader,
                size,
                filename,
                content_type,
            } => {
                let (loaded, on_progress) = (loaded.clone(), on_progress.clone());
                let stream = ReaderStream::with_capacity(reader, PIECE).inspect(move |piece| {
                    if let Ok(piece) = piece {
                        let length = piece.len() as u64;
                        let loaded = loaded.fetch_add(length, Ordering::Relaxed) + length;
                        on_progress(Progress { loaded, total });
                    }
                });
                let content_type = if content_type.is_empty() {
                    "application/octet-stream".into()
                } else {
                    content_type
                };
                let part = Part::stream_with_length(reqwest::Body::wrap_stream(stream), size)
                    .file_name(filename)
                    .mime_str(&content_type)?;
                form.part(name, part)
            }
        };
    }
    Ok(form)
}

impl Api {
    pub async fn upload(
        &self,
        staging: &Staging,
        payload: HttpUploadPayload,
        on_progress: impl Fn(Progress) + Send + Sync + 'static,
    ) -> CommandResult<HttpResponsePayload> {
        let work = async {
            // the boundary is set with the form, so a Content-Type of the caller is dropped
            let mut headers = payload.headers.clone();
            headers.retain(|name, _| !name.eq_ignore_ascii_case("content-type"));
            let call = self
                .call(&payload.method, &payload.url, &headers)?
                .multipart(form(staging, &payload.parts, on_progress).await?);
            read_response(call.send().await?, ResponseType::Json).await
        };
        let result = self.cancels.run(&payload.request_id, work).await;
        for part in &payload.parts {
            if let UploadPart::Staged { upload_id, .. } = part {
                staging.discard(upload_id).await;
            }
        }
        result
    }
}
