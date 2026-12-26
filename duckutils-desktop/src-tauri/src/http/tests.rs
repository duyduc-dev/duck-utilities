use std::{
    sync::{Arc, Mutex},
    time::Duration,
};

use serde_json::json;
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::{TcpListener, TcpStream},
    sync::mpsc,
};

use super::*;

async fn server() -> (Api, TcpListener) {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let api = Api::new(&format!("http://{}/api", listener.local_addr().unwrap())).unwrap();
    (api, listener)
}

/// Accepts one call and reads it until `end` shows up.
async fn accept(listener: &TcpListener, end: &str) -> (TcpStream, String) {
    let (mut socket, _) = listener.accept().await.unwrap();
    let mut received = Vec::new();
    let mut buffer = [0u8; 4096];
    while !String::from_utf8_lossy(&received).contains(end) {
        let read = socket.read(&mut buffer).await.unwrap();
        assert!(read > 0, "the call ended early");
        received.extend_from_slice(&buffer[..read]);
    }
    (socket, String::from_utf8_lossy(&received).into_owned())
}

fn payload<T: serde::de::DeserializeOwned>(value: serde_json::Value) -> T {
    serde_json::from_value(value).unwrap()
}

#[tokio::test]
async fn a_failed_status_is_an_answer_and_no_header_is_added() {
    let (api, listener) = server().await;
    let server = tokio::spawn(async move {
        let (mut socket, call) = accept(&listener, "\r\n\r\n").await;
        socket
            .write_all(b"HTTP/1.1 401 No\r\nX-Thing: a\r\ncontent-length: 7\r\nconnection: close\r\n\r\n{\"a\":1}")
            .await
            .unwrap();
        call
    });
    let answer = api
        .request(payload(
            json!({ "requestId": "1", "method": "GET", "url": "/me", "params": { "page": 2, "q": "x y", "no": null } }),
        ))
        .await
        .unwrap();
    assert_eq!(answer.status, 401);
    assert_eq!(answer.headers["x-thing"], "a");
    assert_eq!(
        answer.body,
        Body::Json {
            value: json!({ "a": 1 })
        }
    );
    let call = server.await.unwrap().to_lowercase();
    let line = call.lines().next().unwrap();
    assert!(
        line.starts_with("get /api/me?") && line.contains("page=2") && line.contains("q=x+y") && !line.contains("no=")
    );
    assert!(!call.contains("authorization") && !call.contains("cookie"));
}

#[tokio::test]
async fn no_server_is_a_network_error_and_a_foreign_url_is_refused() {
    let (api, listener) = server().await;
    drop(listener);
    let error = api
        .request(payload(
            json!({ "requestId": "1", "method": "GET", "url": "/x?secret=1" }),
        ))
        .await
        .unwrap_err();
    assert!(
        matches!(&error, CommandError::Network { message } if !message.contains("secret")),
        "{error:?}"
    );
    let error = api
        .request(payload(
            json!({ "requestId": "2", "method": "GET", "url": "@evil.test/" }),
        ))
        .await
        .unwrap_err();
    assert!(matches!(error, CommandError::Internal { .. }));
}

fn chunked(data: &[u8]) -> Vec<u8> {
    let mut piece = format!("{:x}\r\n", data.len()).into_bytes();
    piece.extend_from_slice(data);
    piece.extend_from_slice(b"\r\n");
    piece
}

#[tokio::test]
async fn stream_chunks_arrive_at_once_and_cancel_closes_the_connection() {
    let (api, listener) = server().await;
    let api = Arc::new(api);
    let (send, mut chunks) = mpsc::unbounded_channel();
    let call = tokio::spawn({
        let api = api.clone();
        async move {
            api.stream(
                payload(json!({ "requestId": "s", "method": "POST", "url": "/chat", "data": {} })),
                move |chunk| send.send(chunk).is_ok(),
            )
            .await
        }
    });
    let (mut socket, request) = accept(&listener, "{}").await;
    assert!(request.to_lowercase().contains("accept: text/event-stream"));
    socket
        .write_all(b"HTTP/1.1 200 OK\r\ntransfer-encoding: chunked\r\n\r\n")
        .await
        .unwrap();
    // each piece is read while the server has not sent the next: nothing is buffered
    for piece in ["data: one\n\n", "data: two\n\n"] {
        socket.write_all(&chunked(piece.as_bytes())).await.unwrap();
        let got = tokio::time::timeout(Duration::from_secs(5), chunks.recv())
            .await
            .unwrap()
            .unwrap();
        assert_eq!(got, piece);
    }
    api.cancels.cancel("s");
    assert_eq!(call.await.unwrap().unwrap_err(), CommandError::Aborted);
    let mut rest = [0u8; 16];
    let read = tokio::time::timeout(Duration::from_secs(5), socket.read(&mut rest))
        .await
        .unwrap();
    assert_eq!(read.unwrap_or(0), 0);
}

#[tokio::test]
async fn a_cancel_that_comes_first_still_aborts() {
    let (api, _listener) = server().await;
    api.cancels.cancel("early");
    let error = api
        .request(payload(json!({ "requestId": "early", "method": "GET", "url": "/x" })))
        .await
        .unwrap_err();
    assert_eq!(error, CommandError::Aborted);
}

#[tokio::test]
async fn upload_streams_the_staged_pieces_and_removes_them() {
    let (api, listener) = server().await;
    let folder = std::env::temp_dir().join(format!("duck-upload-test-{}", std::process::id()));
    let staging = Staging::new(folder.clone());
    staging.append("f-1", b"hello ").await.unwrap();
    staging.append("f-1", b"world").await.unwrap();
    assert!(staging.append("../x", b"no").await.is_err());

    let server = tokio::spawn(async move {
        let (mut socket, mut call) = accept(&listener, "\r\n\r\n").await;
        let mut buffer = [0u8; 4096];
        // the closing boundary ends with two dashes
        while !call.ends_with("--\r\n") {
            let read = socket.read(&mut buffer).await.unwrap();
            call.push_str(&String::from_utf8_lossy(&buffer[..read]));
        }
        socket
            .write_all(b"HTTP/1.1 200 OK\r\ncontent-length: 2\r\nconnection: close\r\n\r\nok")
            .await
            .unwrap();
        call
    });
    let seen = Arc::new(Mutex::new(Vec::new()));
    let record = seen.clone();
    let answer = api
        .upload(
            &staging,
            payload(json!({ "requestId": "u", "method": "POST", "url": "/files", "headers": { "Content-Type": "bad" }, "parts": [
                { "kind": "text", "name": "note", "value": "hi" },
                { "kind": "staged", "name": "file", "filename": "a.txt", "contentType": "text/plain", "uploadId": "f-1" },
            ] })),
            move |progress| record.lock().unwrap().push((progress.loaded, progress.total)),
        )
        .await
        .unwrap();
    assert_eq!(answer.body, Body::Text { value: "ok".into() });
    let call = server.await.unwrap();
    assert!(call.contains("multipart/form-data; boundary=") && !call.contains("content-type: bad"));
    assert!(call.contains("filename=\"a.txt\"") && call.contains("hello world"));
    assert_eq!(seen.lock().unwrap().last(), Some(&(13, 13)));
    assert!(!folder.join("f-1").exists());
    let _ = std::fs::remove_dir_all(folder);
}
