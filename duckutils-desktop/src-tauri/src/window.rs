//! The main window. It is made here and not by the config, to save downloads: without a handler the
//! webview drops the app's "download this file" links.

use std::path::{Path, PathBuf};

use tauri::{App, WebviewWindowBuilder, webview::DownloadEvent};

/// `path`, or "name (2).ext" and so on when it is taken: a download never replaces a file.
fn free_path(path: &Path) -> PathBuf {
    let stem = path.file_stem().unwrap_or_default().to_string_lossy().into_owned();
    let extension = path
        .extension()
        .map(|e| format!(".{}", e.to_string_lossy()))
        .unwrap_or_default();
    std::iter::once(path.to_path_buf())
        .chain((2..1000).map(|number| path.with_file_name(format!("{stem} ({number}){extension}"))))
        .find(|candidate| !candidate.exists())
        .unwrap_or_else(|| path.to_path_buf())
}

pub fn open_main(app: &App) -> tauri::Result<()> {
    let config = app.config().app.windows.first().ok_or(tauri::Error::WindowNotFound)?;
    WebviewWindowBuilder::from_config(app.handle(), config)?
        .on_download(|_, event| {
            if let DownloadEvent::Requested { destination, .. } = event {
                *destination = free_path(destination);
            }
            true
        })
        .build()?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_taken_name_gets_a_number() {
        let folder = std::env::temp_dir().join(format!("duck-download-test-{}", std::process::id()));
        std::fs::create_dir_all(&folder).unwrap();
        let path = folder.join("a.pdf");
        assert_eq!(free_path(&path), path);
        std::fs::write(&path, "x").unwrap();
        assert_eq!(free_path(&path), folder.join("a (2).pdf"));
        std::fs::remove_dir_all(folder).unwrap();
    }
}
