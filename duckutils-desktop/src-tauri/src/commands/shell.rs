use crate::error::{CommandError, CommandResult};

/// Only web addresses: anything else could start a program.
fn is_web(url: &str) -> bool {
    reqwest::Url::parse(url).is_ok_and(|url| matches!(url.scheme(), "http" | "https"))
}

#[tauri::command]
pub fn open_external(url: String) -> CommandResult<()> {
    if !is_web(&url) {
        return Err(CommandError::internal("only http and https addresses are opened"));
    }
    tauri_plugin_opener::open_url(url, None::<&str>).map_err(CommandError::internal)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_web_addresses() {
        assert!(is_web("https://duckai.asia/x"));
        for url in ["file:///etc/passwd", "javascript:alert(1)", "duckai.asia", "vscode://x"] {
            assert!(!is_web(url), "{url}");
        }
    }
}
