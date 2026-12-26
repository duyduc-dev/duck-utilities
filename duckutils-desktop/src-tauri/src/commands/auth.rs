//! The saved session, kept as the app wrote it. The Keychain can block (and ask the user), so each call
//! runs on a thread of its own.

use crate::{
    config::KEYCHAIN_SERVICE,
    error::{CommandError, CommandResult},
    secrets::{self, Keychain},
};

const ACCOUNT: &str = "session";

async fn keychain<T: Send + 'static>(
    work: impl FnOnce(&Keychain) -> CommandResult<T> + Send + 'static,
) -> CommandResult<T> {
    tauri::async_runtime::spawn_blocking(move || {
        work(&Keychain {
            service: KEYCHAIN_SERVICE,
        })
    })
    .await
    .map_err(CommandError::internal)?
}

#[tauri::command]
pub async fn auth_get() -> CommandResult<Option<String>> {
    keychain(|store| secrets::load(store, ACCOUNT)).await
}

#[tauri::command]
pub async fn auth_set(value: String) -> CommandResult<()> {
    keychain(move |store| secrets::save(store, ACCOUNT, &value)).await
}

#[tauri::command]
pub async fn auth_clear() -> CommandResult<()> {
    keychain(|store| secrets::remove(store, ACCOUNT)).await
}
