//! Which slash commands work in Duckutils mode.
//!
//! Most of Claurst's commands drive the local agent: its providers, sessions, plugins, hooks and skills. The
//! backend owns all of that here, so only the commands that make sense stay, and the rest say so.

/// What to do with a slash command.
#[derive(Debug, PartialEq, Eq)]
pub enum Route {
    /// A terminal UI command (theme, vim mode, copy, help, exit): Claurst runs it as usual.
    Ui,
    /// Start a new conversation on the server.
    NewConversation,
    /// List the backend's models, or switch to one.
    Model(String),
    /// Show where this session is connected.
    Status,
    /// Not available: the command belongs to the local agent.
    Refused,
}

pub fn route(name: &str, args: &str) -> Route {
    match name {
        "help" | "h" | "exit" | "quit" | "q" | "theme" | "color" | "color-set" | "vim" | "vi" | "keybindings" | "copy"
        | "version" | "v" | "terminal-setup" | "export" => Route::Ui,
        "new" | "clear" | "reset" => Route::NewConversation,
        "model" => Route::Model(args.trim().to_owned()),
        "status" | "session" => Route::Status,
        _ => Route::Refused,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_commands_that_make_sense_with_a_backend_agent_stay() {
        for name in ["help", "exit", "quit", "theme", "vim", "copy"] {
            assert_eq!(route(name, ""), Route::Ui, "{name}");
        }
        for name in ["new", "clear", "reset"] {
            assert_eq!(route(name, ""), Route::NewConversation, "{name}");
        }
        assert_eq!(route("model", " m1 "), Route::Model("m1".into()));
        assert_eq!(route("status", ""), Route::Status);
        // these would run a local agent, plugins, hooks, providers or local sessions
        for name in ["compact", "init", "mcp", "plugin", "skills", "agents", "goal", "resume", "connect", "login", "config", "bashes", "review", "remote-control", "my-project-template"] {
            assert_eq!(route(name, ""), Route::Refused, "{name}");
        }
    }
}
