//! Client-side workspace tools. Requests from the server are untrusted.
use anyhow::{bail, Context, Result};
use serde_json::{json, Value};
use std::fs;
use std::io::{self, IsTerminal, Write};
use std::path::{Component, Path, PathBuf};

const MAX_BYTES: usize = 100_000;

fn safe_path(root: &Path, name: &str, create: bool) -> Result<PathBuf> {
    let relative = Path::new(name);
    if relative.is_absolute() {
        bail!("Absolute paths are not allowed");
    }
    for component in relative.components() {
        match component {
            Component::Normal(part) => {
                let s = part.to_string_lossy().to_ascii_lowercase();
                if s == ".git"
                    || s == ".ssh"
                    || s.starts_with(".env")
                    || s.ends_with(".pem")
                    || s.ends_with(".key")
                {
                    bail!("Protected path");
                }
            }
            Component::CurDir => (),
            _ => bail!("Path traversal is not allowed"),
        }
    }
    let candidate = root.join(relative);
    let mut cursor = root.to_path_buf();
    for component in relative.components() {
        cursor.push(component);
        if let Ok(metadata) = fs::symlink_metadata(&cursor) {
            if metadata.file_type().is_symlink() {
                bail!("Symlinks are not allowed");
            }
        }
    }
    let resolved = if create && !candidate.exists() {
        let parent = candidate.parent().context("Invalid path")?.canonicalize()?;
        parent.join(candidate.file_name().context("Invalid filename")?)
    } else {
        candidate.canonicalize()?
    };
    if !resolved.starts_with(root) {
        bail!("Path escapes workspace");
    }
    Ok(resolved)
}

fn safe_display(text: &str) -> String {
    text.chars()
        .flat_map(|c| {
            if c.is_control() && c != '\n' && c != '\t' {
                c.escape_default().collect::<Vec<_>>()
            } else {
                vec![c]
            }
        })
        .collect()
}

fn approve(description: &str) -> bool {
    if !io::stdin().is_terminal() {
        return false;
    }
    eprintln!("\n{}\nApprove? [y/N] ", safe_display(description));
    let _ = io::stderr().flush();
    let mut answer = String::new();
    io::stdin().read_line(&mut answer).is_ok() && answer.trim().eq_ignore_ascii_case("y")
}

fn perform(root: &Path, tool: &str, args: &Value) -> Result<(bool, String)> {
    let path = || {
        args.get("path")
            .and_then(Value::as_str)
            .context("Missing path")
    };
    match tool {
        "read_file" => {
            let file = safe_path(root, path()?, false)?;
            if !fs::metadata(&file)?.is_file() {
                bail!("Not a file");
            }
            if fs::metadata(&file)?.len() > MAX_BYTES as u64 {
                bail!("File exceeds 100 KB");
            }
            let offset = args.get("offset").and_then(Value::as_u64).unwrap_or(1);
            let limit = args.get("limit").and_then(Value::as_u64).unwrap_or(400);
            if offset == 0 || limit == 0 || limit > 10_000 {
                bail!("Invalid line offset or limit");
            }
            let contents = fs::read_to_string(file)?;
            let lines = contents
                .lines()
                .skip((offset - 1) as usize)
                .take(limit as usize)
                .collect::<Vec<_>>();
            Ok((true, lines.join("\n")))
        }
        "list_files" => {
            let dir = safe_path(
                root,
                args.get("path").and_then(Value::as_str).unwrap_or("."),
                false,
            )?;
            let mut entries = Vec::new();
            for item in fs::read_dir(dir)? {
                let item = item?;
                let name = item.file_name().to_string_lossy().to_string();
                if name == ".git" || name == ".ssh" || name.starts_with(".env") {
                    continue;
                }
                entries.push(name);
                if entries.len() >= 1000 {
                    break;
                }
            }
            entries.sort();
            Ok((true, entries.join("\n")))
        }
        "edit_file" => {
            let old = args
                .get("old_text")
                .and_then(Value::as_str)
                .context("Missing old_text")?;
            let new = args
                .get("new_text")
                .and_then(Value::as_str)
                .context("Missing new_text")?;
            if new.len() > MAX_BYTES {
                bail!("Edit exceeds 100 KB");
            }
            let file = safe_path(root, path()?, true)?;
            let exists = file.exists();
            let contents = if exists {
                fs::read_to_string(&file)?
            } else {
                String::new()
            };
            if contents.len() > MAX_BYTES {
                bail!("File exceeds 100 KB");
            }
            let updated = if !exists && old.is_empty() {
                new.to_owned()
            } else {
                if old.is_empty() || contents.matches(old).count() != 1 {
                    bail!("old_text must match exactly once");
                }
                contents.replacen(old, new, 1)
            };
            if !approve(&format!(
                "Edit {}\n--- old\n{}\n+++ new\n{}",
                path()?,
                old,
                new
            )) {
                return Ok((false, "User denied edit".into()));
            }
            // Recheck both the resolved path and file contents after approval.
            if safe_path(root, path()?, true)? != file
                || file.exists() != exists
                || (exists && fs::read_to_string(&file)? != contents)
            {
                bail!("File changed during approval");
            }
            fs::write(file, updated)?;
            Ok((true, "Edit applied".into()))
        }
        "run_command" => Ok((
            false,
            "Command execution is not yet supported by this CLI".into(),
        )),
        _ => bail!("Unknown client tool"),
    }
}

pub fn execute(root: &Path, request: &Value) -> Value {
    let call_id = request.get("callId").and_then(Value::as_str).unwrap_or("");
    let tool = request.get("tool").and_then(Value::as_str).unwrap_or("");
    let args = request.get("args").unwrap_or(&Value::Null);
    let (status, content) = match perform(root, tool, args) {
        Ok((true, text)) => ("ok", text),
        Ok((false, text)) => ("denied", text),
        Err(e) => ("error", format!("{e:#}")),
    };
    json!({"callId": call_id, "status": status, "content": content})
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn blocks_traversal_and_secrets() {
        let root = std::env::current_dir().unwrap();
        assert!(safe_path(&root, "../secret", false).is_err());
        assert!(safe_path(&root, ".env", false).is_err());
        assert!(safe_path(&root, ".git/config", false).is_err());
    }
    #[test]
    fn sanitizes_terminal_escape() {
        assert_eq!(safe_display("x\u{1b}[2J"), "x\\u{1b}[2J");
    }
}
