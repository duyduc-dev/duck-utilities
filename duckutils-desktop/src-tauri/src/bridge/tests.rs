use std::sync::{Arc, Mutex};

use futures_util::{SinkExt, StreamExt};
use serde_json::{Value, json};
use tokio_tungstenite::{
    MaybeTlsStream, WebSocketStream, connect_async,
    tungstenite::{Message, client::IntoClientRequest},
};

use super::{server::allowed_extension, *};
use crate::config::EXTENSION_IDS;

#[derive(Default)]
struct Memory(Mutex<Option<String>>);

impl SecretStore for Memory {
    fn load(&self) -> CommandResult<Option<String>> {
        Ok(self.0.lock().unwrap().clone())
    }
    fn save(&self, value: &str) -> CommandResult<()> {
        *self.0.lock().unwrap() = Some(value.into());
        Ok(())
    }
}

type Client = WebSocketStream<MaybeTlsStream<tokio::net::TcpStream>>;

async fn start(heartbeat: Duration) -> (Arc<Bridge>, String) {
    let bridge = Bridge::with_heartbeat(Memory::default(), |_| {}, heartbeat);
    let listener = Bridge::listen(0).await.unwrap();
    let address = format!("ws://{}", listener.local_addr().unwrap());
    tokio::spawn(bridge.clone().serve(listener));
    (bridge, address)
}

async fn open(address: &str, origin: &str) -> Result<Client, tokio_tungstenite::tungstenite::Error> {
    let mut request = address.into_client_request().unwrap();
    request.headers_mut().insert("origin", origin.parse().unwrap());
    connect_async(request).await.map(|(socket, _)| socket)
}

async fn next(client: &mut Client) -> Value {
    loop {
        let message = tokio::time::timeout(Duration::from_secs(5), client.next())
            .await
            .unwrap();
        if let Message::Text(text) = message.expect("closed").unwrap() {
            return serde_json::from_str(&text).unwrap();
        }
    }
}

async fn send(client: &mut Client, id: &str, kind: &str, payload: Value) {
    let frame = json!({ "id": id, "type": kind, "payload": payload });
    client.send(Message::text(frame.to_string())).await.unwrap();
}

async fn hello(address: &str, id: &str, token: Option<&str>) -> Client {
    let mut client = open(address, &format!("chrome-extension://{id}")).await.unwrap();
    let mut payload = json!({ "version": "0.2.0", "extensionId": id });
    if let Some(token) = token {
        payload["token"] = json!(token);
    }
    send(&mut client, "h", "hello", payload).await;
    client
}

async fn pair(address: &str, id: &str, code: &str) -> (Client, Value) {
    let mut client = hello(address, id, None).await;
    send(&mut client, "p", "pair", json!({ "code": code })).await;
    let answer = next(&mut client).await;
    (client, answer)
}

async fn resume(address: &str, id: &str, token: &str) -> (Client, Value) {
    let mut client = hello(address, id, Some(token)).await;
    let answer = next(&mut client).await;
    (client, answer)
}

fn token_of(answer: &Value) -> String {
    answer["payload"]["token"].as_str().unwrap().to_string()
}

#[test]
fn only_the_two_extension_origins_are_allowed() {
    for id in EXTENSION_IDS {
        assert_eq!(allowed_extension(Some(&format!("chrome-extension://{id}"))), Some(id));
    }
    let id = EXTENSION_IDS[0];
    for origin in [None, Some("null"), Some("https://duckai.asia"), Some(id)] {
        assert_eq!(allowed_extension(origin), None);
    }
    assert_eq!(allowed_extension(Some(&format!("chrome-extension://{id}.evil"))), None);
}

#[tokio::test]
async fn another_origin_is_turned_away() {
    let (_bridge, address) = start(Duration::from_secs(20)).await;
    assert!(open(&address, "https://evil.test").await.is_err());
    assert!(
        open(&address, "chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa")
            .await
            .is_err()
    );
}

#[tokio::test]
async fn pairs_once_then_returns_with_the_token_and_answers_requests() {
    let (bridge, address) = start(Duration::from_secs(20)).await;
    let call = json!({ "id": "a", "action": "ping" });
    assert_eq!(bridge.request(call.clone(), None).await["code"], "not_connected");

    let code = bridge.pairing_code().unwrap();
    let (mut client, answer) = pair(&address, EXTENSION_IDS[0], &code).await;
    assert_eq!(answer["type"], "paired");
    let token = token_of(&answer);
    client.close(None).await.unwrap();
    assert_ne!(code, bridge.pairing_code().unwrap());
    assert_eq!(pair(&address, EXTENSION_IDS[0], &code).await.1["type"], "denied");

    let (mut client, answer) = resume(&address, EXTENSION_IDS[0], &token).await;
    assert_eq!(answer["type"], "ready");
    assert_eq!(bridge.status().version.as_deref(), Some("0.2.0"));

    let ask = |call: Value, timeout| {
        let bridge = bridge.clone();
        tokio::spawn(async move { bridge.request(call, timeout).await })
    };
    let waiting = ask(call.clone(), None);
    let request = next(&mut client).await;
    assert_eq!((&request["type"], &request["payload"]), (&json!("request"), &call));
    send(
        &mut client,
        request["id"].as_str().unwrap(),
        "response",
        json!({ "id": "a", "ok": true }),
    )
    .await;
    assert_eq!(waiting.await.unwrap(), json!({ "id": "a", "ok": true }));

    let late = ask(call.clone(), Some(Duration::from_millis(20))).await.unwrap();
    assert_eq!((&late["id"], &late["code"]), (&json!("a"), &json!("timeout")));
    next(&mut client).await;

    // a reset tells the extension, ends the waiting request and the token
    let waiting = ask(call.clone(), None);
    next(&mut client).await;
    bridge.reset_pairing().unwrap();
    assert_eq!(next(&mut client).await["type"], "denied");
    assert_eq!(waiting.await.unwrap()["code"], "not_connected");
    assert!(!bridge.status().connected);
    assert_eq!(resume(&address, EXTENSION_IDS[0], &token).await.1["type"], "denied");
}

#[tokio::test]
async fn a_second_extension_is_refused_and_the_same_one_replaces_itself() {
    let (bridge, address) = start(Duration::from_secs(20)).await;
    let (_first, answer) = pair(&address, EXTENSION_IDS[0], &bridge.pairing_code().unwrap()).await;
    let token = token_of(&answer);

    let mut second = hello(&address, EXTENSION_IDS[1], None).await;
    send(
        &mut second,
        "p",
        "pair",
        json!({ "code": bridge.pairing_code().unwrap() }),
    )
    .await;
    let closed = tokio::time::timeout(Duration::from_secs(5), second.next())
        .await
        .unwrap();
    assert!(matches!(closed, Some(Ok(Message::Close(Some(frame)))) if u16::from(frame.code) == 1013));

    let (_again, answer) = resume(&address, EXTENSION_IDS[0], &token).await;
    assert_eq!(answer["type"], "ready");
    assert!(bridge.status().connected);
}

#[tokio::test]
async fn codes_lock_after_five_wrong_tries() {
    let (bridge, address) = start(Duration::from_secs(20)).await;
    for _ in 0..5 {
        assert_eq!(pair(&address, EXTENSION_IDS[0], "WRONG000").await.1["type"], "denied");
    }
    let code = bridge.pairing_code().unwrap();
    assert_eq!(pair(&address, EXTENSION_IDS[0], &code).await.1["type"], "denied");
}

#[tokio::test]
async fn pings_and_drops_a_silent_extension() {
    let (bridge, address) = start(Duration::from_millis(50)).await;
    let (mut client, _) = pair(&address, EXTENSION_IDS[0], &bridge.pairing_code().unwrap()).await;
    assert_eq!(next(&mut client).await["type"], "ping");
    tokio::time::sleep(Duration::from_millis(400)).await;
    assert!(!bridge.status().connected);
}

/// Serves the bridge for a client outside this process (the extension's own `DesktopLink`), by hand:
/// `DUCK_BRIDGE_PORT=… cargo test serve_for_a_client -- --ignored --nocapture`.
#[tokio::test]
#[ignore]
async fn serve_for_a_client() {
    let port = std::env::var("DUCK_BRIDGE_PORT").unwrap().parse().unwrap();
    let bridge = Bridge::with_heartbeat(
        Memory::default(),
        |status| println!("status {status:?}"),
        Duration::from_secs(1),
    );
    let listener = Bridge::listen(port).await.unwrap();
    println!("code {}", bridge.pairing_code().unwrap());
    tokio::spawn(bridge.clone().serve(listener));
    while !bridge.status().connected {
        tokio::time::sleep(Duration::from_millis(50)).await;
    }
    println!(
        "reply {}",
        bridge.request(json!({ "id": "1", "action": "ping" }), None).await
    );
    tokio::time::sleep(Duration::from_secs(5)).await;
    println!("after heartbeats connected={}", bridge.status().connected);
    bridge.reset_pairing().unwrap();
    tokio::time::sleep(Duration::from_secs(1)).await;
}
