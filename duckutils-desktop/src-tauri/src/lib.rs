// DuckAI desktop: a thin native shell. The UI is the duckutils-fe web app (dev server in
// development, its built files in a release), so web and desktop stay the same.

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .run(tauri::generate_context!())
        .expect("error while running the DuckAI desktop app");
}
