//! The client against a small HTTP server that plays the backend.

use std::sync::{Arc, Mutex};
use std::time::Duration;

use duckutils_client::{Client, Event, ToolResult, ToolStatus};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

#[derive(Debug, Clone)]
struct Request {
    method: String,
    path: String,
    authorization: Option<String>,
    body: String,
}

/// What the fake server answers: a status line, headers, and a body sent in the pieces given.
struct Reply {
    status: &'static str,
    headers: Vec<(&'static str, String)>,
    pieces: Vec<Vec<u8>>,
}

impl Reply {
    fn json(body: &str) -> Reply {
        Reply { status: "200 OK", headers: vec![("Content-Type", "application/json".into())], pieces: vec![body.as_bytes().to_vec()] }
    }
    fn status(status: &'static str, body: &str) -> Reply {
        Reply { status, headers: vec![("Content-Type", "application/json".into())], pieces: vec![body.as_bytes().to_vec()] }
    }
}

type Handler = Arc<dyn Fn(&Request) -> Reply + Send + Sync>;

/// Starts the server; returns its API URL and the requests it got.
async fn serve(handler: Handler) -> (String, Arc<Mutex<Vec<Request>>>) {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://127.0.0.1:{}/api", listener.local_addr().unwrap().port());
    let seen = Arc::new(Mutex::new(Vec::new()));
    let log = seen.clone();

    tokio::spawn(async move {
        loop {
            let Ok((mut stream, _)) = listener.accept().await else {
                return;
            };
            let handler = handler.clone();
            let log = log.clone();
            tokio::spawn(async move {
                let mut data = Vec::new();
                let mut buffer = [0u8; 4096];
                let (head, mut body) = loop {
                    let read = stream.read(&mut buffer).await.unwrap();
                    data.extend_from_slice(&buffer[..read]);
                    if let Some(end) = data.windows(4).position(|w| w == b"\r\n\r\n") {
                        let head = String::from_utf8_lossy(&data[..end]).to_string();
                        break (head, data[end + 4..].to_vec());
                    }
                    if read == 0 {
                        return;
                    }
                };
                let length = head
                    .lines()
                    .find_map(|line| line.to_ascii_lowercase().strip_prefix("content-length:").map(|v| v.trim().parse::<usize>().unwrap()))
                    .unwrap_or(0);
                while body.len() < length {
                    let read = stream.read(&mut buffer).await.unwrap();
                    body.extend_from_slice(&buffer[..read]);
                }
                let mut first = head.lines().next().unwrap().split(' ');
                let request = Request {
                    method: first.next().unwrap().to_owned(),
                    path: first.next().unwrap().to_owned(),
                    authorization: head.lines().find_map(|l| l.strip_prefix("authorization: ").map(str::to_owned)),
                    body: String::from_utf8_lossy(&body).to_string(),
                };
                log.lock().unwrap().push(request.clone());

                let reply = handler(&request);
                let total: usize = reply.pieces.iter().map(Vec::len).sum();
                let mut response = format!("HTTP/1.1 {}\r\nContent-Length: {total}\r\nConnection: close\r\n", reply.status);
                for (name, value) in &reply.headers {
                    response.push_str(&format!("{name}: {value}\r\n"));
                }
                response.push_str("\r\n");
                stream.write_all(response.as_bytes()).await.unwrap();
                for piece in &reply.pieces {
                    stream.write_all(piece).await.unwrap();
                    stream.flush().await.unwrap();
                    tokio::time::sleep(Duration::from_millis(20)).await;
                }
            });
        }
    });
    (url, seen)
}

const TOKENS: &str = r#"{"status":"OK","data":{"accessToken":"access-1","refreshToken":"refresh-1"}}"#;

#[tokio::test]
async fn downloads_only_from_the_backend_and_enforces_the_size_limit() {
    let handler: Handler = Arc::new(|request| match request.path.as_str() {
        "/api/auth/login" => Reply::json(TOKENS),
        "/api/v1/conversation-attachments/a-1" => {
            Reply { status: "200 OK", headers: vec![("Content-Type", "image/png".into())], pieces: vec![b"screenshot".to_vec()] }
        }
        _ => Reply::status("404 Not Found", "{}"),
    });
    let (url, seen) = serve(handler).await;
    let client = Client::new(&url).unwrap();
    client.login("me@example.com", "secret").await.unwrap();
    assert_eq!(client.download_attachment("a-1", 10).await.unwrap(), b"screenshot");
    assert!(client.download_attachment("a-1", 9).await.is_err());
    assert!(client.download_attachment("../secret", 100).await.is_err());
    let requests = seen.lock().unwrap();
    assert_eq!(requests.len(), 3);
    assert!(requests[1..].iter().all(|r| r.authorization.as_deref() == Some("Bearer access-1")));
}

#[tokio::test]
async fn a_conversation_from_sign_in_to_a_tool_result() {
    let handler: Handler = Arc::new(|request| {
        match (request.method.as_str(), request.path.as_str()) {
            ("POST", "/api/auth/login") => Reply::json(TOKENS),
            ("GET", "/api/v1/models") => Reply::json(r#"{"data":[{"id":"m1","name":"Model one","note":null}]}"#),
            ("POST", "/api/v1/conversations") => Reply::json(r#"{"data":{"id":"0b7e-4a","title":"New chat"}}"#),
            ("POST", "/api/v1/conversations/0b7e-4a/messages") => {
                let stream = "event: message_started\ndata: {\"assistantMessageId\":\"msg-1\"}\n\n\
                          : keepalive\n\n\
                          event: delta\ndata: {\"text\":\"Xin ch\u{e0}o\"}\n\n\
                          event: client_tool_call\ndata: {\"callId\":\"c1\",\"tool\":\"read_file\",\"args\":{\"path\":\"a.txt\"},\"timeoutSeconds\":60}\n\n\
                          event: completed\ndata: {\"assistantMessage\":{}}\n\n";
                // the bytes arrive in pieces that cut an event (and a character) in two
                let bytes = stream.as_bytes();
                let (a, b) = bytes.split_at(stream.find("ch\u{e0}o").unwrap() + 3);
                Reply { status: "200 OK", headers: vec![("Content-Type", "text/event-stream".into())], pieces: vec![a.to_vec(), b.to_vec()] }
            }
            ("POST", "/api/v1/conversations/0b7e-4a/messages/msg-1/tool-results") => Reply::json(r#"{"data":null}"#),
            other => panic!("unexpected request {other:?}"),
        }
    });
    let (url, seen) = serve(handler).await;

    let client = Client::new(&url).unwrap();
    client.login("me@example.com", "secret").await.unwrap();
    let models = client.models().await.unwrap();
    let conversation = client.create_conversation().await.unwrap();
    let mut stream = client.send_message(&conversation, "m1", "Read a.txt", &["read_file", "run_command"]).await.unwrap();

    let mut events = Vec::new();
    while let Some(event) = stream.next().await.unwrap() {
        events.push(event);
    }
    client.submit_tool_result(&conversation, "msg-1", &ToolResult::new("c1", ToolStatus::Denied, "No.")).await.unwrap();

    assert_eq!(models[0].id, "m1");
    assert_eq!(
        events,
        vec![
            Event::MessageStarted { assistant_message_id: "msg-1".into() },
            Event::Delta { text: "Xin chào".into() },
            Event::ClientToolCall { call_id: "c1".into(), tool: "read_file".into(), args: serde_json::json!({"path": "a.txt"}), timeout_seconds: 60 },
            Event::Completed { attachments: vec![] },
        ]
    );

    let seen = seen.lock().unwrap();
    // the password goes to the login only; everything after carries the access token
    assert_eq!(seen[0].authorization, None);
    assert_eq!(serde_json::from_str::<serde_json::Value>(&seen[0].body).unwrap()["password"], "secret");
    assert!(seen[1..].iter().all(|r| r.authorization.as_deref() == Some("Bearer access-1")));
    assert!(seen[1..].iter().all(|r| !r.body.contains("secret")));
    let message: serde_json::Value = serde_json::from_str(&seen[3].body).unwrap();
    assert_eq!(message["content"], "Read a.txt");
    assert_eq!(message["modelId"], "m1");
    assert_eq!(message["clientTools"], serde_json::json!(["read_file", "run_command"]));
    let result: serde_json::Value = serde_json::from_str(&seen[4].body).unwrap();
    assert_eq!(result, serde_json::json!({"callId": "c1", "status": "denied", "content": "No."}));
}

#[tokio::test]
async fn loads_ordered_conversation_and_rejects_bad_ids_and_missing_conversations() {
    let handler: Handler = Arc::new(|request| match request.path.as_str() {
        "/api/auth/login" => Reply::json(TOKENS),
        "/api/v1/conversations/c-1" => Reply::json(
            r#"{"data":{"id":"c-1","title":"Chat","messages":[{"role":"user","content":"Hello","attachments":[]},{"role":"assistant","content":"Hi","status":"completed"}]}}"#,
        ),
        _ => Reply::status("404 Not Found", r#"{"message":"Conversation not found"}"#),
    });
    let (url, seen) = serve(handler).await;
    let client = Client::new(&url).unwrap();
    client.login("me@example.com", "secret").await.unwrap();
    let history = client.conversation("c-1").await.unwrap();
    assert_eq!(history.title, "Chat");
    assert_eq!(history.messages[0].role, duckutils_client::MessageRole::User);
    assert_eq!(history.messages[0].content, "Hello");
    assert_eq!(history.messages[1].role, duckutils_client::MessageRole::Assistant);
    assert_eq!(history.messages[1].content, "Hi");
    assert!(client.conversation("missing").await.unwrap_err().to_string().contains("Conversation not found"));
    assert!(client.conversation("../bad").await.is_err());
    let seen = seen.lock().unwrap();
    assert_eq!(seen.len(), 3);
    assert_eq!(seen[1].authorization.as_deref(), Some("Bearer access-1"));
}

#[tokio::test]
async fn an_expired_token_is_refreshed_once_and_the_request_repeated() {
    let handler: Handler = Arc::new(|request| match (request.method.as_str(), request.path.as_str(), request.authorization.as_deref()) {
        ("POST", "/api/auth/login", _) => Reply::json(TOKENS),
        ("GET", "/api/v1/models", Some("Bearer access-1")) => Reply::status("401 Unauthorized", r#"{"message":"expired"}"#),
        ("POST", "/api/auth/refresh", _) => Reply::json(r#"{"data":{"accessToken":"access-2","refreshToken":"refresh-2"}}"#),
        ("GET", "/api/v1/models", Some("Bearer access-2")) => Reply::json(r#"{"data":[{"id":"m1","name":"One"}]}"#),
        other => panic!("unexpected request {other:?}"),
    });
    let (url, seen) = serve(handler).await;

    let client = Client::new(&url).unwrap();
    client.login("me@example.com", "secret").await.unwrap();
    let models = client.models().await.unwrap();

    assert_eq!(models.len(), 1);
    let paths: Vec<_> = seen.lock().unwrap().iter().map(|r| r.path.clone()).collect();
    assert_eq!(paths, ["/api/auth/login", "/api/v1/models", "/api/auth/refresh", "/api/v1/models"]);
    let refresh: serde_json::Value = serde_json::from_str(&seen.lock().unwrap()[2].body).unwrap();
    assert_eq!(refresh["refreshToken"], "refresh-1");
}

#[tokio::test]
async fn a_refused_refresh_gives_the_original_unauthorized_answer() {
    let handler: Handler = Arc::new(|request| match request.path.as_str() {
        "/api/auth/login" => Reply::json(TOKENS),
        "/api/auth/refresh" => Reply::status("401 Unauthorized", r#"{"message":"bad refresh token"}"#),
        _ => Reply::status("401 Unauthorized", r#"{"message":"expired"}"#),
    });
    let (url, _) = serve(handler).await;

    let client = Client::new(&url).unwrap();
    client.login("me@example.com", "secret").await.unwrap();
    let error = client.models().await.unwrap_err().to_string();

    assert!(error.contains("401"), "{error}");
    assert!(error.contains("expired"), "{error}");
}

#[tokio::test]
async fn a_redirect_is_not_followed_so_the_token_stays_with_the_backend() {
    let (elsewhere, elsewhere_seen) = serve(Arc::new(|_| Reply::json(r#"{"data":[]}"#))).await;
    let target = elsewhere.replace("/api", "/stolen");
    let handler: Handler = Arc::new(move |request| match request.path.as_str() {
        "/api/auth/login" => Reply::json(TOKENS),
        _ => Reply { status: "302 Found", headers: vec![("Location", target.clone())], pieces: vec![Vec::new()] },
    });
    let (url, _) = serve(handler).await;

    let client = Client::new(&url).unwrap();
    client.login("me@example.com", "secret").await.unwrap();
    let error = client.models().await.unwrap_err().to_string();

    assert!(error.contains("302"), "{error}");
    assert!(elsewhere_seen.lock().unwrap().is_empty());
}

#[tokio::test]
async fn a_malformed_event_and_a_failed_reply_are_errors() {
    let handler: Handler = Arc::new(|request| match request.path.as_str() {
        "/api/auth/login" => Reply::json(TOKENS),
        "/api/v1/conversations/c-1/messages" => Reply {
            status: "200 OK",
            headers: vec![("Content-Type", "text/event-stream".into())],
            pieces: vec![b"event: delta\ndata: {broken\n\n".to_vec()],
        },
        _ => Reply::status("404 Not Found", r#"{"message":"Conversation not found"}"#),
    });
    let (url, _) = serve(handler).await;

    let client = Client::new(&url).unwrap();
    client.login("me@example.com", "secret").await.unwrap();

    let mut stream = client.send_message("c-1", "m1", "hi", &[]).await.unwrap();
    assert!(stream.next().await.unwrap_err().to_string().contains("malformed 'delta' event"));

    let missing = client.send_message("c-2", "m1", "hi", &[]).await.err().unwrap().to_string();
    assert!(missing.contains("Conversation not found"), "{missing}");
    // an id with a separator never reaches the network
    assert!(client.send_message("a/b", "m1", "hi", &[]).await.is_err());
}
