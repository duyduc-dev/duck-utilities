use std::{env, fs, path::Path};

const KEY: &str = "VITE_API_URL";
const DEFAULT_API_URL: &str = "http://localhost:8080/api";

fn main() {
    println!("cargo:rustc-env=DUCK_API_URL={}", api_url());
    tauri_build::build()
}

/// The API base the webview is built with, found the way Vite finds it, so both sides agree: the environment,
/// then `.env.<mode>.local`, `.env.<mode>`, `.env.local`, `.env` of the desktop folder.
fn api_url() -> String {
    println!("cargo:rerun-if-env-changed={KEY}");
    let dev = env::var("DEP_TAURI_DEV").is_ok_and(|value| value == "true");
    let mode = if dev { "development" } else { "production" };
    let files = [
        format!("../.env.{mode}.local"),
        format!("../.env.{mode}"),
        "../.env.local".to_string(),
        "../.env".to_string(),
    ];
    for file in &files {
        // a path that does not exist would make cargo rebuild every time
        if Path::new(file).exists() {
            println!("cargo:rerun-if-changed={file}");
        }
    }
    env::var(KEY)
        .ok()
        .or_else(|| files.iter().find_map(|file| read_key(file)))
        .map(|value| value.trim().trim_end_matches('/').to_string())
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| DEFAULT_API_URL.to_string())
}

fn read_key(file: &str) -> Option<String> {
    fs::read_to_string(file).ok()?.lines().find_map(|line| {
        let (key, value) = line.trim().split_once('=')?;
        (key.trim() == KEY).then(|| value.trim().trim_matches(['"', '\'']).to_string())
    })
}
