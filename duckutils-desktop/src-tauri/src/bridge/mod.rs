//! The browser bridge: the extension connects to a WebSocket on this machine and answers the same requests a
//! web page sends it. Nothing here knows about Tauri, so it is tested with a real socket.

mod frames;
mod pairing;
mod server;

#[cfg(test)]
mod tests;

use std::{
    collections::HashMap,
    sync::{
        Arc, Mutex, MutexGuard,
        atomic::{AtomicU64, Ordering},
    },
    time::{Duration, Instant},
};

use serde::Serialize;
use serde_json::{Value, json};
use tokio::sync::{mpsc, oneshot};

use frames::Frame;
use pairing::Pairing;

use crate::error::CommandResult;

/// How long a request waits for its answer, when the caller does not say.
const TIMEOUT: Duration = Duration::from_secs(60);
/// Wrong codes allowed in one window, so the code cannot be guessed.
const CODE_TRIES: u32 = 5;
const CODE_WINDOW: Duration = Duration::from_secs(60);

#[derive(Debug, Clone, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BrowserStatus {
    pub connected: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub extension_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub version: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum BridgeError {
    NotConnected,
    Timeout,
}

impl BridgeError {
    /// The reply the app gets instead of the extension's: it reads like one, so nothing has to reject.
    fn reply(self, call: &Value) -> Value {
        let (code, error) = match self {
            Self::NotConnected => ("not_connected", "The extension is not installed."),
            Self::Timeout => ("timeout", "The browser did not answer in time."),
        };
        json!({ "id": call["id"], "ok": false, "error": error, "code": code })
    }
}

/// Keeps the pairing between runs.
pub trait SecretStore: Send + Sync {
    fn load(&self) -> CommandResult<Option<String>>;
    fn save(&self, value: &str) -> CommandResult<()>;
}

type StatusSink = Box<dyn Fn(BrowserStatus) + Send + Sync>;

struct Connection {
    number: u64,
    extension_id: String,
    version: String,
    /// Dropping it closes the socket.
    outgoing: mpsc::UnboundedSender<Frame>,
}

#[derive(Default)]
struct State {
    connection: Option<Connection>,
    pending: HashMap<String, oneshot::Sender<Value>>,
    failures: u32,
    failed_since: Option<Instant>,
}

pub struct Bridge {
    store: Box<dyn SecretStore>,
    pairing: Mutex<Option<Pairing>>,
    state: Mutex<State>,
    on_status: StatusSink,
    numbers: AtomicU64,
    heartbeat: Duration,
}

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

impl Bridge {
    pub fn new(
        store: impl SecretStore + 'static,
        on_status: impl Fn(BrowserStatus) + Send + Sync + 'static,
    ) -> Arc<Self> {
        Self::with_heartbeat(store, on_status, Duration::from_secs(20))
    }

    fn with_heartbeat(
        store: impl SecretStore + 'static,
        on_status: impl Fn(BrowserStatus) + Send + Sync + 'static,
        heartbeat: Duration,
    ) -> Arc<Self> {
        Arc::new(Self {
            store: Box::new(store),
            pairing: Mutex::default(),
            state: Mutex::default(),
            on_status: Box::new(on_status),
            numbers: AtomicU64::new(1),
            heartbeat,
        })
    }

    /// The saved pairing, made on the first use.
    fn pairing(&self) -> CommandResult<Pairing> {
        let mut pairing = lock(&self.pairing);
        if let Some(pairing) = pairing.as_ref() {
            return Ok(pairing.clone());
        }
        let loaded = match self.store.load()?.as_deref().and_then(Pairing::parse) {
            Some(loaded) => loaded,
            None => {
                let fresh = Pairing::fresh()?;
                self.store.save(&fresh.stored())?;
                fresh
            }
        };
        *pairing = Some(loaded.clone());
        Ok(loaded)
    }

    fn keep(&self, pairing: Pairing) -> CommandResult<()> {
        self.store.save(&pairing.stored())?;
        *lock(&self.pairing) = Some(pairing);
        Ok(())
    }

    pub fn pairing_code(&self) -> CommandResult<String> {
        Ok(self.pairing()?.code)
    }

    /// A new secret and code: every token stops working, and the extension is told and disconnected.
    pub fn reset_pairing(&self) -> CommandResult<()> {
        self.keep(Pairing::fresh()?)?;
        let number = {
            let mut state = lock(&self.state);
            state.failures = 0;
            state.connection.as_ref().map(|connection| {
                let _ = connection.outgoing.send(Frame::empty("denied"));
                connection.number
            })
        };
        match number {
            Some(number) => self.disconnected(number),
            None => (self.on_status)(self.status()),
        }
        Ok(())
    }

    pub fn status(&self) -> BrowserStatus {
        match &lock(&self.state).connection {
            Some(connection) => BrowserStatus {
                connected: true,
                extension_id: Some(connection.extension_id.clone()),
                version: Some(connection.version.clone()),
            },
            None => BrowserStatus::default(),
        }
    }

    /// Sends one request of the extension's protocol and waits for its answer, which it gives back as it
    /// is. It never fails (see `BridgeError::reply`) and is never sent twice.
    pub async fn request(&self, call: Value, timeout: Option<Duration>) -> Value {
        let timeout = timeout.unwrap_or_else(|| timeout_of(&call));
        let frame = Frame::new("request", call.clone());
        let id = frame.id.clone();
        let (answer, answered) = oneshot::channel();
        let sent = {
            let mut state = lock(&self.state);
            let sent = state
                .connection
                .as_ref()
                .is_some_and(|connection| connection.outgoing.send(frame).is_ok());
            if sent {
                state.pending.insert(id.clone(), answer);
            }
            sent
        };
        if !sent {
            return BridgeError::NotConnected.reply(&call);
        }
        let result = tokio::time::timeout(timeout, answered).await;
        lock(&self.state).pending.remove(&id);
        match result {
            Ok(Ok(reply)) => reply,
            // the sender was dropped: the connection ended
            Ok(Err(_)) => BridgeError::NotConnected.reply(&call),
            Err(_) => BridgeError::Timeout.reply(&call),
        }
    }

    /// Whether a code may be tried now.
    fn code_open(&self) -> bool {
        let mut state = lock(&self.state);
        if state.failed_since.is_some_and(|since| since.elapsed() > CODE_WINDOW) {
            state.failures = 0;
            state.failed_since = None;
        }
        state.failures < CODE_TRIES
    }

    fn code_failed(&self) {
        let mut state = lock(&self.state);
        state.failures += 1;
        state.failed_since.get_or_insert_with(Instant::now);
    }

    /// Makes an authenticated socket the connection. The same extension replaces itself (its worker was
    /// restarted); another one is refused while the first is there.
    fn connected(&self, extension_id: String, version: String, outgoing: mpsc::UnboundedSender<Frame>) -> Option<u64> {
        let number = self.numbers.fetch_add(1, Ordering::Relaxed);
        {
            let mut state = lock(&self.state);
            if state
                .connection
                .as_ref()
                .is_some_and(|connection| connection.extension_id != extension_id)
            {
                return None;
            }
            // the answers of an old socket will not come
            state.pending.clear();
            state.connection = Some(Connection {
                number,
                extension_id,
                version,
                outgoing,
            });
        }
        (self.on_status)(self.status());
        Some(number)
    }

    fn disconnected(&self, number: u64) {
        {
            let mut state = lock(&self.state);
            if state
                .connection
                .as_ref()
                .is_none_or(|connection| connection.number != number)
            {
                return;
            }
            state.connection = None;
            // dropping the senders answers the waiting requests with "not connected"
            state.pending.clear();
        }
        (self.on_status)(self.status());
    }

    fn answered(&self, number: u64, frame: Frame) {
        let mut state = lock(&self.state);
        if frame.kind != "response"
            || state
                .connection
                .as_ref()
                .is_none_or(|connection| connection.number != number)
        {
            return;
        }
        if let Some(answer) = state.pending.remove(&frame.id) {
            let _ = answer.send(frame.payload);
        }
    }
}

/// "wait" and "attach" take as long as they are asked to, on top of the usual time.
fn timeout_of(call: &Value) -> Duration {
    let is_long = matches!(call["action"].as_str(), Some("wait" | "attach" | "confirm"));
    let seconds = if is_long {
        call["seconds"].as_u64().unwrap_or(0)
    } else {
        0
    };
    TIMEOUT + Duration::from_secs(seconds.min(300))
}
