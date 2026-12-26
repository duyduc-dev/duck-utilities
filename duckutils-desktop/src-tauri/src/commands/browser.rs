use std::{sync::Arc, time::Duration};

use serde_json::Value;
use tauri::State;

use crate::{
    bridge::{Bridge, BrowserStatus, SecretStore},
    config::KEYCHAIN_SERVICE,
    error::{CommandError, CommandResult},
    secrets::{self, Keychain},
};

const ACCOUNT: &str = "pairing";

/// The bridge's pairing in the Keychain.
pub struct PairingSecret;

impl SecretStore for PairingSecret {
    fn load(&self) -> CommandResult<Option<String>> {
        secrets::load(
            &Keychain {
                service: KEYCHAIN_SERVICE,
            },
            ACCOUNT,
        )
    }

    fn save(&self, value: &str) -> CommandResult<()> {
        secrets::save(
            &Keychain {
                service: KEYCHAIN_SERVICE,
            },
            ACCOUNT,
            value,
        )
    }
}

/// Never rejects: what went wrong comes back as an `ok: false` reply.
#[tauri::command]
pub async fn browser_request(
    bridge: State<'_, Arc<Bridge>>,
    request: Value,
    timeout_ms: Option<u64>,
) -> CommandResult<Value> {
    Ok(bridge.request(request, timeout_ms.map(Duration::from_millis)).await)
}

#[tauri::command]
pub fn browser_status(bridge: State<'_, Arc<Bridge>>) -> BrowserStatus {
    bridge.status()
}

async fn blocking<T: Send + 'static>(
    bridge: State<'_, Arc<Bridge>>,
    work: impl FnOnce(&Bridge) -> CommandResult<T> + Send + 'static,
) -> CommandResult<T> {
    let bridge = bridge.inner().clone();
    tauri::async_runtime::spawn_blocking(move || work(&bridge))
        .await
        .map_err(CommandError::internal)?
}

#[tauri::command]
pub async fn browser_pairing_code(bridge: State<'_, Arc<Bridge>>) -> CommandResult<String> {
    blocking(bridge, Bridge::pairing_code).await
}

#[tauri::command]
pub async fn browser_pairing_reset(bridge: State<'_, Arc<Bridge>>) -> CommandResult<()> {
    blocking(bridge, Bridge::reset_pairing).await
}
