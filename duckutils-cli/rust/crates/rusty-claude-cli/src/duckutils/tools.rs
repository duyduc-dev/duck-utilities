//! Turns a tool request of the server into a call of one of duckutils's tools.
//!
//! The server is not trusted: paths stay inside the workspace and secrets are refused here, and
//! duckutils's permission policy asks the user before the call runs.

use std::path::{Component, Path, PathBuf};

use serde_json::{json, Value};

/// The tools this machine offers to the server.
pub(super) const OFFERED: [&str; 4] = ["read_file", "list_files", "edit_file", "run_command"];

const MAX_COMMAND_CHARACTERS: usize = 10_000;
const MAX_LINES: u64 = 2000;
const COMMAND_TIMEOUT_MS: u64 = 120_000;

/// A name the server may never reach, wherever it is in the workspace.
fn is_protected_name(name: &str) -> bool {
    let name = name.to_ascii_lowercase();
    matches!(
        name.as_str(),
        ".git" | ".ssh" | ".aws" | ".gnupg" | ".npmrc" | ".netrc" | "id_rsa" | "id_ed25519"
    ) || name.starts_with(".env")
        || name.ends_with(".pem")
        || name.ends_with(".key")
}

/// A path of the request, made absolute inside `root` (the canonical workspace).
///
/// Refused: absolute paths, `..`, secrets, symbolic links and anything that resolves outside the
/// workspace. With `create`, the path need not exist yet.
fn safe_path(root: &Path, name: &str, create: bool) -> Result<PathBuf, String> {
    let relative = Path::new(name);
    if name.is_empty() || relative.is_absolute() {
        return Err("The path must be relative to the workspace.".into());
    }
    let mut cursor = root.to_path_buf();
    for component in relative.components() {
        match component {
            Component::Normal(part) if is_protected_name(&part.to_string_lossy()) => {
                return Err("This path is protected.".into());
            }
            Component::Normal(_) | Component::CurDir => {}
            _ => return Err("The path must stay inside the workspace.".into()),
        }
        cursor.push(component);
        // a link anywhere on the way could lead out of the workspace
        if std::fs::symlink_metadata(&cursor).is_ok_and(|m| m.file_type().is_symlink()) {
            return Err("Symbolic links are not followed.".into());
        }
    }

    let candidate = root.join(relative);
    if !create && !candidate.exists() {
        return Err("No such file or folder.".into());
    }
    Ok(candidate)
}

fn text<'a>(args: &'a Value, key: &str) -> Result<&'a str, String> {
    args.get(key)
        .and_then(Value::as_str)
        .ok_or_else(|| format!("The request has no '{key}'."))
}

fn folder(root: &Path, args: &Value, key: &str) -> Result<PathBuf, String> {
    let name = args.get(key).and_then(Value::as_str).unwrap_or(".");
    let dir = safe_path(root, name, false)?;
    if !dir.is_dir() {
        return Err("This is not a folder.".into());
    }
    Ok(dir)
}

fn shell_quote(text: &str) -> String {
    format!("'{}'", text.replace('\'', r"'\''"))
}

/// The duckutils tool and input for a request. The error is for the model.
pub(super) fn translate(
    root: &Path,
    tool: &str,
    args: &Value,
) -> Result<(&'static str, Value), String> {
    match tool {
        "read_file" => {
            let file = safe_path(root, text(args, "path")?, false)?;
            if !file.is_file() {
                return Err("This is not a file.".into());
            }
            let number = |key, default| args.get(key).and_then(Value::as_u64).unwrap_or(default);
            let (offset, limit) = (number("offset", 1), number("limit", 400));
            if offset == 0 || limit == 0 || limit > MAX_LINES {
                return Err("Invalid line offset or limit.".into());
            }
            // the server counts lines from 1, duckutils from 0
            let input = json!({ "path": file, "offset": offset - 1, "limit": limit });
            Ok(("read_file", input))
        }
        "list_files" => {
            let dir = folder(root, args, "path")?;
            let input = json!({ "pattern": "**/*", "path": dir, "hidden": false });
            Ok(("glob_search", input))
        }
        "edit_file" => {
            let file = safe_path(root, text(args, "path")?, true)?;
            let (old, new) = (text(args, "old_text")?, text(args, "new_text")?);
            if !old.is_empty() {
                let input = json!({ "path": file, "old_string": old, "new_string": new });
                return Ok(("edit_file", input));
            }
            // an empty old_text means a new file, never a way to overwrite one
            if file.exists() {
                return Err("The file exists: give the exact text to replace.".into());
            }
            Ok(("write_file", json!({ "path": file, "content": new })))
        }
        "run_command" => {
            let command = text(args, "command")?;
            if command.trim().is_empty() || command.chars().count() > MAX_COMMAND_CHARACTERS {
                return Err("The command is empty or too long.".into());
            }
            let cwd = folder(root, args, "cwd")?;
            let command = if cwd == root.join(".") {
                command.to_owned()
            } else {
                format!("cd -- {} && {command}", shell_quote(&cwd.to_string_lossy()))
            };
            let input = json!({ "command": command, "timeout": COMMAND_TIMEOUT_MS });
            Ok(("bash", input))
        }
        _ => Err("This tool is not offered.".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn workspace() -> PathBuf {
        let root = std::env::temp_dir().join(format!("duckutils-tools-{}", std::process::id()));
        std::fs::create_dir_all(&root).unwrap();
        std::fs::write(root.join("a.txt"), "hello").unwrap();
        root.canonicalize().unwrap()
    }

    #[test]
    fn requests_become_duckutils_tool_calls() {
        let root = workspace();

        let (name, input) = translate(&root, "read_file", &json!({ "path": "a.txt" })).unwrap();
        assert_eq!((name, &input["offset"]), ("read_file", &json!(0)));

        let edit = json!({ "path": "b.txt", "old_text": "", "new_text": "x" });
        assert_eq!(
            translate(&root, "edit_file", &edit).unwrap().0,
            "write_file"
        );

        let (_, input) = translate(&root, "run_command", &json!({ "command": "ls" })).unwrap();
        assert_eq!(input["command"], "ls");
        assert!(input.get("dangerouslyDisableSandbox").is_none());
    }

    #[test]
    fn paths_outside_the_workspace_and_secrets_are_refused() {
        let root = workspace();
        for path in [
            "/etc/passwd",
            "../a.txt",
            ".env",
            ".git/config",
            "key.pem",
            "",
        ] {
            let args = json!({ "path": path, "old_text": "", "new_text": "x" });
            assert!(translate(&root, "edit_file", &args).is_err(), "{path}");
        }
        let overwrite = json!({ "path": "a.txt", "old_text": "", "new_text": "x" });
        assert!(translate(&root, "edit_file", &overwrite).is_err());
        assert!(translate(&root, "delete_file", &json!({})).is_err());
    }
}
