//! Every message of the bridge is `{ id, type, payload }` (DESKTOP_CONTRACT.md, "browser").

use std::sync::atomic::{AtomicU64, Ordering};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

#[derive(Debug, Serialize, Deserialize)]
pub struct Frame {
    #[serde(default)]
    pub id: String,
    #[serde(rename = "type")]
    pub kind: String,
    #[serde(default)]
    pub payload: Value,
}

impl Frame {
    /// A frame with an id of its own.
    pub fn new(kind: &str, payload: Value) -> Self {
        static NEXT: AtomicU64 = AtomicU64::new(1);
        let id = format!("app-{}", NEXT.fetch_add(1, Ordering::Relaxed));
        Self {
            id,
            kind: kind.into(),
            payload,
        }
    }

    pub fn empty(kind: &str) -> Self {
        Self::new(kind, json!({}))
    }
}
