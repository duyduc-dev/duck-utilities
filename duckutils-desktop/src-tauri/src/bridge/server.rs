//! The socket side: who may connect, the handshake, and the frames of one connection.

use std::{sync::Arc, time::Duration};

use futures_util::{SinkExt, StreamExt};
use serde_json::json;
use tokio::{
    net::{TcpListener, TcpStream},
    sync::mpsc,
    time::{Instant, timeout},
};
use tokio_tungstenite::{
    WebSocketStream, accept_hdr_async_with_config,
    tungstenite::{
        Message,
        handshake::server::{ErrorResponse, Request, Response},
        http::StatusCode,
        protocol::{CloseFrame, WebSocketConfig, frame::coding::CloseCode},
    },
};

use super::{Bridge, frames::Frame};
use crate::config::EXTENSION_IDS;

/// For the upgrade and each step of the handshake.
const STEP: Duration = Duration::from_secs(10);
/// A screenshot is a few megabytes.
const MAX_MESSAGE: usize = 32 * 1024 * 1024;

type Socket = WebSocketStream<TcpStream>;

/// How a socket that may not stay is turned away.
#[derive(Clone, Copy)]
enum Refusal {
    /// A wrong code or token: the extension forgets its token and does not try again by itself.
    Denied,
    /// Not now (another extension is connected, the Keychain failed): it may try again.
    Later,
}

/// The extension id of an `Origin` header, when it is one that may connect.
pub(super) fn allowed_extension(origin: Option<&str>) -> Option<&'static str> {
    let id = origin?.strip_prefix("chrome-extension://")?;
    EXTENSION_IDS.iter().find(|allowed| **allowed == id).copied()
}

async fn upgrade(stream: TcpStream) -> Option<(Socket, &'static str)> {
    let mut extension = None;
    #[allow(clippy::result_large_err)] // the signature is tungstenite's
    let check = |request: &Request, response: Response| {
        extension = allowed_extension(request.headers().get("origin").and_then(|value| value.to_str().ok()));
        if extension.is_some() {
            return Ok(response);
        }
        let mut refused = ErrorResponse::new(None);
        *refused.status_mut() = StatusCode::FORBIDDEN;
        Err(refused)
    };
    let config = WebSocketConfig::default()
        .max_message_size(Some(MAX_MESSAGE))
        .max_frame_size(Some(MAX_MESSAGE));
    let socket = timeout(STEP, accept_hdr_async_with_config(stream, check, Some(config)))
        .await
        .ok()?
        .ok()?;
    Some((socket, extension?))
}

async fn write(socket: &mut Socket, frame: &Frame) -> bool {
    let Ok(text) = serde_json::to_string(frame) else {
        return false;
    };
    matches!(timeout(STEP, socket.send(Message::text(text))).await, Ok(Ok(())))
}

/// The next frame of the protocol; None when the socket is done. What cannot be read is skipped.
async fn read(socket: &mut Socket) -> Option<Frame> {
    loop {
        match socket.next().await?.ok()? {
            Message::Text(text) => match serde_json::from_str(&text) {
                Ok(frame) => return Some(frame),
                Err(_) => continue,
            },
            Message::Close(_) => return None,
            _ => continue,
        }
    }
}

/// The next frame of this kind, within the time of one step.
async fn expect(socket: &mut Socket, kind: &str) -> Result<Frame, Refusal> {
    match timeout(STEP, read(socket)).await {
        Ok(Some(frame)) if frame.kind == kind => Ok(frame),
        _ => Err(Refusal::Later),
    }
}

async fn refuse(socket: &mut Socket, refusal: Refusal) {
    let code = match refusal {
        Refusal::Denied => {
            write(socket, &Frame::empty("denied")).await;
            CloseCode::Policy
        }
        Refusal::Later => CloseCode::Again,
    };
    let _ = timeout(
        STEP,
        socket.close(Some(CloseFrame {
            code,
            reason: "".into(),
        })),
    )
    .await;
}

struct Greeting {
    version: String,
    welcome: Frame,
}

impl Bridge {
    pub async fn listen(port: u16) -> std::io::Result<TcpListener> {
        TcpListener::bind(("127.0.0.1", port)).await
    }

    pub async fn serve(self: Arc<Self>, listener: TcpListener) {
        loop {
            match listener.accept().await {
                Ok((stream, _)) => {
                    let bridge = self.clone();
                    tokio::spawn(async move { bridge.connection(stream).await });
                }
                // such as out of file handles: wait, do not spin
                Err(_) => tokio::time::sleep(Duration::from_secs(1)).await,
            }
        }
    }

    /// `hello` with a token is answered `ready`; `hello` without one is followed by `pair` with the code,
    /// answered `paired` with a token.
    async fn greet(&self, socket: &mut Socket, extension_id: &str) -> Result<Greeting, Refusal> {
        let hello = expect(socket, "hello").await?.payload;
        if hello["extensionId"].as_str() != Some(extension_id) {
            return Err(Refusal::Denied);
        }
        let version = hello["version"].as_str().unwrap_or_default().to_string();
        let pairing = self.pairing().map_err(|_| Refusal::Later)?;
        if let Some(token) = hello["token"].as_str() {
            if !pairing.is_token(extension_id, token) {
                return Err(Refusal::Denied);
            }
            return Ok(Greeting {
                version,
                welcome: Frame::empty("ready"),
            });
        }
        let code = expect(socket, "pair").await?.payload;
        if !self.code_open() {
            return Err(Refusal::Denied);
        }
        // read again: the code may have been used or reset while we waited for it
        let pairing = self.pairing().map_err(|_| Refusal::Later)?;
        if !pairing.is_code(code["code"].as_str().unwrap_or_default()) {
            self.code_failed();
            return Err(Refusal::Denied);
        }
        // a code works once
        pairing
            .with_new_code()
            .and_then(|next| self.keep(next))
            .map_err(|_| Refusal::Later)?;
        let welcome = Frame::new("paired", json!({ "token": pairing.token(extension_id) }));
        Ok(Greeting { version, welcome })
    }

    async fn connection(self: Arc<Self>, stream: TcpStream) {
        let Some((mut socket, extension_id)) = upgrade(stream).await else {
            return;
        };
        let greeting = match self.greet(&mut socket, extension_id).await {
            Ok(greeting) => greeting,
            Err(refusal) => return refuse(&mut socket, refusal).await,
        };
        let (outgoing, mut queued) = mpsc::unbounded_channel();
        // queued first, so no request can get ahead of the welcome
        let _ = outgoing.send(greeting.welcome);
        let Some(number) = self.connected(extension_id.to_string(), greeting.version, outgoing) else {
            return refuse(&mut socket, Refusal::Later).await;
        };
        self.run(&mut socket, &mut queued, number).await;
        self.disconnected(number);
        let _ = timeout(STEP, socket.close(None)).await;
    }

    async fn run(&self, socket: &mut Socket, queued: &mut mpsc::UnboundedReceiver<Frame>, number: u64) {
        // a JSON ping, not a WebSocket one: only a message resets the service worker's idle timer
        let mut beat = tokio::time::interval_at(Instant::now() + self.heartbeat, self.heartbeat);
        let mut heard = Instant::now();
        loop {
            tokio::select! {
                frame = queued.recv() => match frame {
                    Some(frame) => if !write(socket, &frame).await { return },
                    // replaced or reset
                    None => return,
                },
                frame = read(socket) => match frame {
                    Some(frame) => {
                        heard = Instant::now();
                        self.answered(number, frame);
                    }
                    None => return,
                },
                _ = beat.tick() => {
                    if heard.elapsed() > self.heartbeat * 3 || !write(socket, &Frame::empty("ping")).await {
                        return;
                    }
                }
            }
        }
    }
}
