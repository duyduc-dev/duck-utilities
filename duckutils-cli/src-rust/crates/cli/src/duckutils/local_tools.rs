//! The tools the Duckutils server asks this machine to run (`client_tool_call`).
//!
//! The server is not trusted. Each request is checked here (paths stay inside the workspace, secrets are
//! protected) and is then run by Claurst's own tool, which asks the user through the permission dialog. A file
//! change or a command never happens without that approval.

use std::path::{Component, Path, PathBuf};

use claurst_tools::{PermissionLevel, Tool, ToolContext};
use duckutils_client::ToolStatus;
use serde_json::{json, Value};

/// The tools this machine offers to the server.
pub const OFFERED: [&str; 4] = ["read_file", "list_files", "edit_file", "run_command"];

const MAX_LIST_ENTRIES: usize = 1000;
const MAX_COMMAND_CHARACTERS: usize = 10_000;
const MAX_LINES: u64 = 2000;
const COMMAND_TIMEOUT_MS: u64 = 120_000;

/// What the server asked for, checked and turned into a call of one of Claurst's tools.
pub struct Prepared {
    /// The name of the Claurst tool, which the transcript shows.
    pub tool_name: &'static str,
    /// Its input, which the transcript shows before the user is asked.
    pub input: Value,
    action: Action,
}

enum Action {
    /// Run the Claurst tool `tool_name` with `input`.
    Tool,
    /// List a folder (Claurst has no tool that lists folders with their sub-folders).
    List { dir: PathBuf },
    /// Run the Bash tool in a folder of the workspace.
    Command { cwd: PathBuf },
}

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
/// Refused: absolute paths, `..`, secrets, symbolic links and anything that resolves outside the workspace. With
/// `create`, the path need not exist yet: its nearest existing folder must be inside the workspace.
fn safe_path(root: &Path, name: &str, create: bool) -> Result<PathBuf, String> {
    let relative = Path::new(name);
    if name.is_empty() || relative.is_absolute() {
        return Err("The path must be relative to the workspace.".into());
    }
    for component in relative.components() {
        match component {
            Component::Normal(part) => {
                if is_protected_name(&part.to_string_lossy()) {
                    return Err("This path is protected.".into());
                }
            }
            Component::CurDir => {}
            _ => return Err("The path must stay inside the workspace.".into()),
        }
    }

    // a link anywhere on the way could lead out of the workspace
    let mut cursor = root.to_path_buf();
    for component in relative.components() {
        cursor.push(component);
        if let Ok(metadata) = std::fs::symlink_metadata(&cursor) {
            if metadata.file_type().is_symlink() {
                return Err("Symbolic links are not followed.".into());
            }
        }
    }

    let candidate = root.join(relative);
    let resolved = if candidate.exists() {
        candidate.canonicalize().map_err(|e| e.to_string())?
    } else if create {
        // the nearest folder that exists, then the parts that do not exist yet (they are plain names)
        let mut existing = candidate.clone();
        let mut missing = Vec::new();
        while !existing.exists() {
            let Some(name) = existing.file_name().map(|n| n.to_owned()) else {
                return Err("Invalid path.".into());
            };
            missing.push(name);
            existing.pop();
        }
        let mut resolved = existing.canonicalize().map_err(|e| e.to_string())?;
        resolved.extend(missing.iter().rev());
        resolved
    } else {
        return Err("No such file or folder.".into());
    };

    if !resolved.starts_with(root) {
        return Err("The path must stay inside the workspace.".into());
    }
    Ok(resolved)
}

fn text<'a>(args: &'a Value, key: &str) -> Result<&'a str, String> {
    args.get(key).and_then(Value::as_str).ok_or_else(|| format!("The request has no '{key}'."))
}

fn number(args: &Value, key: &str, default: u64) -> u64 {
    args.get(key).and_then(Value::as_u64).unwrap_or(default)
}

/// Checks a request of the server and turns it into a call of a Claurst tool. The error is for the model.
pub fn prepare(workspace: &Path, tool: &str, args: &Value) -> Result<Prepared, String> {
    match tool {
        "read_file" => {
            let file = safe_path(workspace, text(args, "path")?, false)?;
            if !file.is_file() {
                return Err("This is not a file.".into());
            }
            let offset = number(args, "offset", 1);
            let limit = number(args, "limit", 400);
            if offset == 0 || limit == 0 || limit > MAX_LINES {
                return Err("Invalid line offset or limit.".into());
            }
            Ok(Prepared {
                tool_name: "Read",
                input: json!({ "file_path": file, "offset": offset, "limit": limit }),
                action: Action::Tool,
            })
        }
        "list_files" => {
            let dir = safe_path(workspace, args.get("path").and_then(Value::as_str).unwrap_or("."), false)?;
            if !dir.is_dir() {
                return Err("This is not a folder.".into());
            }
            Ok(Prepared { tool_name: "Glob", input: json!({ "pattern": "*", "path": dir }), action: Action::List { dir } })
        }
        "edit_file" => {
            let file = safe_path(workspace, text(args, "path")?, true)?;
            let old = text(args, "old_text")?;
            let new = text(args, "new_text")?;
            if old.is_empty() {
                // an empty old_text means a new file, never a way to overwrite one
                if file.exists() {
                    return Err("The file exists: give the exact text to replace.".into());
                }
                return Ok(Prepared {
                    tool_name: "Write",
                    input: json!({ "file_path": file, "content": new }),
                    action: Action::Tool,
                });
            }
            Ok(Prepared {
                tool_name: "Edit",
                input: json!({ "file_path": file, "old_string": old, "new_string": new, "replace_all": false }),
                action: Action::Tool,
            })
        }
        "run_command" => {
            let command = text(args, "command")?;
            if command.trim().is_empty() || command.chars().count() > MAX_COMMAND_CHARACTERS {
                return Err("The command is empty or too long.".into());
            }
            let cwd = safe_path(workspace, args.get("cwd").and_then(Value::as_str).unwrap_or("."), false)?;
            if !cwd.is_dir() {
                return Err("The folder to run it in is not a folder.".into());
            }
            Ok(Prepared {
                tool_name: "Bash",
                input: json!({
                    "command": command,
                    "description": "Run this command, asked for by the Duckutils server?",
                    "timeout": COMMAND_TIMEOUT_MS,
                }),
                action: Action::Command { cwd },
            })
        }
        _ => Err("This tool is not offered.".into()),
    }
}

/// Runs a checked request. The user is asked by the tool itself, through the permission handler of `ctx`.
pub async fn execute(prepared: &Prepared, tools: &[Box<dyn Tool>], ctx: &ToolContext) -> (ToolStatus, String) {
    // every call has its own: the user's "no" to one call must not refuse the next
    let mut ctx = ctx.clone();
    ctx.batch_rejection = Default::default();

    if let Action::List { dir } = &prepared.action {
        return list(dir, &ctx).await;
    }
    if let Action::Command { cwd } = &prepared.action {
        ctx.working_dir = cwd.clone();
    }

    let Some(tool) = tools.iter().find(|tool| tool.name() == prepared.tool_name) else {
        return (ToolStatus::Error, format!("The tool {} is not available.", prepared.tool_name));
    };
    if ctx.tool_is_disallowed(tool.name()) {
        return (ToolStatus::Denied, format!("The tool {} is disallowed by the permission rules.", tool.name()));
    }
    // a tool that does not ask by itself is asked for here, as the query loop does
    if !tool.self_gates() && !matches!(tool.permission_level(), PermissionLevel::None | PermissionLevel::ReadOnly) {
        if let Err(error) = ctx.check_permission(tool.name(), &format!("Run {}", tool.name()), false) {
            return (ToolStatus::Denied, error.to_string());
        }
    }

    let result = tool.execute(prepared.input.clone(), &ctx).await;
    if !result.is_error {
        return (ToolStatus::Ok, result.content);
    }
    let denied = result.content.starts_with(claurst_tools::USER_DENIED_MSG)
        || result.content.starts_with(claurst_tools::BATCH_REJECTED_MSG)
        || result.content.starts_with("Permission denied");
    (if denied { ToolStatus::Denied } else { ToolStatus::Error }, result.content)
}

async fn list(dir: &Path, ctx: &ToolContext) -> (ToolStatus, String) {
    if let Err(error) = ctx.check_permission_for_path("Glob", &format!("List {}", dir.display()), dir.to_path_buf(), true) {
        return (ToolStatus::Denied, error.to_string());
    }
    let mut entries = Vec::new();
    let mut reader = match tokio::fs::read_dir(dir).await {
        Ok(reader) => reader,
        Err(error) => return (ToolStatus::Error, error.to_string()),
    };
    while let Ok(Some(entry)) = reader.next_entry().await {
        let name = entry.file_name().to_string_lossy().to_string();
        if is_protected_name(&name) {
            continue;
        }
        // a folder is shown with a slash; a link is not followed
        let is_dir = entry.file_type().await.is_ok_and(|kind| kind.is_dir());
        entries.push(if is_dir { format!("{name}/") } else { name });
        if entries.len() >= MAX_LIST_ENTRIES {
            break;
        }
    }
    entries.sort();
    (ToolStatus::Ok, entries.join("\n"))
}

#[cfg(test)]
pub(crate) mod testing {
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::Arc;
    use std::path::PathBuf;

    use claurst_core::permissions::{PermissionDecision, PermissionHandler, PermissionRequest};
    use claurst_tools::{Tool, ToolContext};

    /// Answers every question the same way and counts them.
    pub(crate) struct Scripted {
        pub answer: PermissionDecision,
        pub asked: Arc<AtomicUsize>,
        /// The tools that asked to change something (a read-only check, such as loading a file, is not a question).
        pub names: Arc<std::sync::Mutex<Vec<String>>>,
    }

    impl PermissionHandler for Scripted {
        fn check_permission(&self, request: &PermissionRequest) -> PermissionDecision {
            self.request_permission(request)
        }
        fn request_permission(&self, request: &PermissionRequest) -> PermissionDecision {
            if !request.is_read_only {
                self.asked.fetch_add(1, Ordering::SeqCst);
                self.names.lock().unwrap().push(request.tool_name.clone());
            }
            if request.is_read_only {
                // reads inside the workspace are allowed by the real manager
                return PermissionDecision::Allow;
            }
            self.answer.clone()
        }
    }

    pub(crate) struct Setup {
        pub root: PathBuf,
        pub ctx: ToolContext,
        pub asked: Arc<AtomicUsize>,
        pub names: Arc<std::sync::Mutex<Vec<String>>>,
        pub tools: Vec<Box<dyn Tool>>,
    }

    pub(crate) fn setup(answer: PermissionDecision) -> Setup {
        let root = std::env::temp_dir().join(format!("duckutils-tools-{}-{:?}", std::process::id(), std::thread::current().id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&root).unwrap();
        let root = root.canonicalize().unwrap();
        let asked = Arc::new(AtomicUsize::new(0));
        let names = Arc::new(std::sync::Mutex::new(Vec::new()));
        let ctx = ToolContext {
            working_dir: root.clone(),
            permission_mode: claurst_core::config::PermissionMode::Default,
            permission_handler: Arc::new(Scripted { answer, asked: asked.clone(), names: names.clone() }),
            cost_tracker: claurst_core::cost::CostTracker::new(),
            session_id: "test".into(),
            file_history: Arc::new(parking_lot::Mutex::new(claurst_core::file_history::FileHistory::new())),
            current_turn: Arc::new(AtomicUsize::new(0)),
            non_interactive: true,
            mcp_manager: None,
            config: claurst_core::config::Config::default(),
            managed_agent_config: None,
            completion_notifier: None,
            pending_permissions: None,
            permission_manager: None,
            user_question_tx: None,
            cancel_token: tokio_util::sync::CancellationToken::new(),
            batch_rejection: Default::default(),
        };
        Setup { root, ctx, asked, names, tools: claurst_tools::all_tools() }
    }
}

#[cfg(test)]
mod tests {
    use std::sync::atomic::Ordering;

    use claurst_core::permissions::PermissionDecision;

    use super::testing::{setup, Setup};
    use super::*;

    async fn run(setup: &Setup, tool: &str, args: Value) -> (ToolStatus, String) {
        match prepare(&setup.root, tool, &args) {
            Ok(prepared) => execute(&prepared, &setup.tools, &setup.ctx).await,
            Err(message) => (ToolStatus::Error, message),
        }
    }

    #[test]
    fn a_path_outside_the_workspace_or_with_a_secret_is_refused() {
        let setup = setup(PermissionDecision::Allow);
        std::fs::write(setup.root.join("ok.txt"), "x").unwrap();
        std::fs::write(setup.root.join(".env"), "SECRET=1").unwrap();
        std::fs::create_dir_all(setup.root.join("sub")).unwrap();
        #[cfg(unix)]
        std::os::unix::fs::symlink("/etc", setup.root.join("link")).unwrap();

        assert!(safe_path(&setup.root, "ok.txt", false).is_ok());
        assert!(safe_path(&setup.root, "sub/new/file.txt", true).is_ok());
        for refused in ["../x", "/etc/passwd", ".env", "sub/../.env", ".git/config", "a/.ssh/id_rsa", "key.pem", "", "missing.txt"] {
            assert!(safe_path(&setup.root, refused, false).is_err(), "{refused}");
        }
        #[cfg(unix)]
        {
            assert!(safe_path(&setup.root, "link", false).is_err());
            assert!(safe_path(&setup.root, "link/passwd", false).is_err());
            assert!(safe_path(&setup.root, "link/new.txt", true).is_err());
        }
    }

    #[tokio::test]
    async fn reading_runs_claursts_read_tool_and_a_listing_shows_folders() {
        let setup = setup(PermissionDecision::Allow);
        std::fs::write(setup.root.join("a.txt"), "one\ntwo\nthree\n").unwrap();
        std::fs::write(setup.root.join(".env"), "SECRET=1").unwrap();
        std::fs::create_dir_all(setup.root.join("src")).unwrap();

        let (status, content) = run(&setup, "read_file", json!({"path": "a.txt", "offset": 2, "limit": 1})).await;
        assert_eq!(status, ToolStatus::Ok);
        assert!(content.contains("two") && !content.contains("three"), "{content}");

        let (status, listing) = run(&setup, "list_files", json!({"path": "."})).await;
        assert_eq!(status, ToolStatus::Ok);
        assert_eq!(listing, "a.txt\nsrc/");

        let (status, message) = run(&setup, "read_file", json!({"path": ".env"})).await;
        assert_eq!(status, ToolStatus::Error);
        assert_eq!(message, "This path is protected.");
    }

    #[tokio::test]
    async fn an_edit_changes_the_file_only_when_the_user_allows_it() {
        let allowed = setup(PermissionDecision::Allow);
        std::fs::write(allowed.root.join("f.txt"), "before").unwrap();
        let edit = json!({"path": "f.txt", "old_text": "before", "new_text": "after"});

        let (status, _) = run(&allowed, "edit_file", edit.clone()).await;
        assert_eq!(status, ToolStatus::Ok);
        assert_eq!(std::fs::read_to_string(allowed.root.join("f.txt")).unwrap(), "after");
        // (a policy allow is confirmed once more by the tool; a user's answer in the dialog is not asked again)
        assert!(allowed.names.lock().unwrap().iter().all(|name| name == "Edit"));
        assert!(!allowed.names.lock().unwrap().is_empty());

        let denied = setup(PermissionDecision::Deny);
        std::fs::write(denied.root.join("f.txt"), "before").unwrap();
        let (status, message) = run(&denied, "edit_file", edit).await;
        assert_eq!(status, ToolStatus::Denied, "{message}");
        assert_eq!(std::fs::read_to_string(denied.root.join("f.txt")).unwrap(), "before");
        assert_eq!(denied.asked.load(Ordering::SeqCst), 1);
    }

    #[tokio::test]
    async fn a_new_file_needs_approval_and_never_overwrites_an_existing_one() {
        let setup = setup(PermissionDecision::Allow);
        std::fs::write(setup.root.join("old.txt"), "keep").unwrap();

        let (status, _) = run(&setup, "edit_file", json!({"path": "docs/new.txt", "old_text": "", "new_text": "hello"})).await;
        assert_eq!(status, ToolStatus::Ok);
        assert_eq!(std::fs::read_to_string(setup.root.join("docs/new.txt")).unwrap(), "hello");
        assert_eq!(setup.names.lock().unwrap().as_slice(), ["Write"]);

        let (status, message) = run(&setup, "edit_file", json!({"path": "old.txt", "old_text": "", "new_text": "gone"})).await;
        assert_eq!(status, ToolStatus::Error);
        assert!(message.contains("The file exists"), "{message}");
        assert_eq!(std::fs::read_to_string(setup.root.join("old.txt")).unwrap(), "keep");
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn a_command_runs_only_when_allowed_and_in_the_folder_asked_for() {
        let allowed = setup(PermissionDecision::Allow);
        std::fs::create_dir_all(allowed.root.join("sub")).unwrap();
        let (status, output) = run(&allowed, "run_command", json!({"command": "pwd", "cwd": "sub"})).await;
        assert_eq!(status, ToolStatus::Ok, "{output}");
        assert!(output.contains("sub"), "{output}");
        assert_eq!(allowed.names.lock().unwrap().as_slice(), ["Bash"]);

        let denied = setup(PermissionDecision::Deny);
        let marker = denied.root.join("ran");
        let (status, _) = run(&denied, "run_command", json!({"command": format!("touch {}", marker.display())})).await;
        assert_eq!(status, ToolStatus::Denied);
        assert!(!marker.exists());

        let (status, message) = run(&denied, "run_command", json!({"command": "ls", "cwd": "../.."})).await;
        assert_eq!(status, ToolStatus::Error);
        assert_eq!(message, "The path must stay inside the workspace.");
    }

    #[tokio::test]
    async fn a_tool_that_is_not_offered_is_refused() {
        let setup = setup(PermissionDecision::Allow);
        let (status, message) = run(&setup, "delete_everything", json!({})).await;
        assert_eq!(status, ToolStatus::Error);
        assert_eq!(message, "This tool is not offered.");
        assert_eq!(setup.asked.load(Ordering::SeqCst), 0);
    }
}
