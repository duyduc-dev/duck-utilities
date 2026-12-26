// DuckAI desktop: the shared app (packages/app) in a native window. The webview never talks to the network,
// the Keychain or the browser extension itself: it asks the commands here (packages/platform/DESKTOP_CONTRACT.md).

mod bridge;
mod commands;
mod config;
mod error;
mod http;
mod secrets;
mod window;

use std::sync::Arc;

use tauri::{Emitter, Manager};

use crate::{
    bridge::Bridge,
    commands::{auth, browser, http as api, shell},
};

/// The bridge runs as long as the app. When the port is taken the app still works, without the browser.
fn start_bridge(app: &tauri::App) {
    let handle = app.handle().clone();
    let bridge = Bridge::new(browser::PairingSecret, move |status| {
        let _ = handle.emit("browser-status", status);
    });
    app.manage(bridge.clone());
    tauri::async_runtime::spawn(async move {
        match Bridge::listen(config::BRIDGE_PORT).await {
            Ok(listener) => Arc::clone(&bridge).serve(listener).await,
            Err(error) => eprintln!("browser bridge not started on port {}: {error}", config::BRIDGE_PORT),
        }
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            app.manage(http::Api::new(config::API_URL)?);
            app.manage(Arc::new(http::Staging::new(
                app.path().app_cache_dir()?.join("uploads"),
            )));
            start_bridge(app);
            window::open_main(app)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            api::http_request,
            api::http_upload,
            api::http_stream,
            api::http_cancel,
            api::upload_stage,
            api::upload_discard,
            auth::auth_get,
            auth::auth_set,
            auth::auth_clear,
            shell::open_external,
            browser::browser_request,
            browser::browser_status,
            browser::browser_pairing_code,
            browser::browser_pairing_reset,
        ])
        .run(tauri::generate_context!())
        .expect("error while running the DuckAI desktop app");
}
