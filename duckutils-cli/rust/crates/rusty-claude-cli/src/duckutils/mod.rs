//! The `duckutils` provider, the default: the Duckutils backend runs the agent and keeps the
//! conversation, and asks this machine to run tools.

mod tools;
mod turn;

use std::collections::HashMap;
use std::io::{BufRead, IsTerminal, Write};
use std::sync::{Mutex, OnceLock};

use duckutils_client::{Client, Model};

pub(crate) use turn::Turn;

const PREFIX: &str = "duckutils/";
/// The first model the backend offers.
const AUTO: &str = "auto";
pub(crate) const MISSING_CREDENTIALS: &str = "missing Duckutils credentials.";
const DEFAULT_API_URL: &str = "http://localhost:8080/api";

/// Tools of duckutils that always ask the user when the Duckutils server is the one calling them.
pub(crate) const ASK_TOOLS: [&str; 3] = ["bash", "edit_file", "write_file"];

pub(crate) fn is_duckutils_model(model: &str) -> bool {
    model
        .strip_prefix(PREFIX)
        .is_some_and(|id| !id.is_empty() && !id.contains(char::is_whitespace))
}

/// The signed-in connection. One per process: duckutils builds a new runtime for every turn.
struct Session {
    /// Owns the connections, so that they outlive the runtimes duckutils makes and drops.
    runtime: tokio::runtime::Runtime,
    client: Client,
    models: Vec<Model>,
    /// duckutils session id to backend conversation id, so `/clear` starts a new conversation.
    conversations: Mutex<HashMap<String, String>>,
}

static SESSION: OnceLock<Session> = OnceLock::new();

fn session() -> Result<&'static Session, String> {
    if let Some(session) = SESSION.get() {
        return Ok(session);
    }
    let session = sign_in()?;
    Ok(SESSION.get_or_init(|| session))
}

fn setting(name: &str) -> Option<String> {
    std::env::var(name)
        .ok()
        .filter(|value| !value.trim().is_empty())
}

fn ask(label: &str, variable: &str, secret: bool) -> Result<String, String> {
    if let Some(value) = setting(variable) {
        return Ok(value);
    }
    if secret {
        return rpassword::prompt_password(label).map_err(|e| e.to_string());
    }
    print!("{label}");
    std::io::stdout().flush().map_err(|e| e.to_string())?;
    let mut line = String::new();
    std::io::stdin()
        .lock()
        .read_line(&mut line)
        .map_err(|e| e.to_string())?;
    Ok(line.trim().to_owned())
}

fn sign_in() -> Result<Session, String> {
    let url = setting("DUCKUTILS_API_URL").unwrap_or_else(|| DEFAULT_API_URL.to_owned());
    let client = Client::new(&url).map_err(|e| format!("{e:#}"))?;
    let runtime = tokio::runtime::Runtime::new().map_err(|e| e.to_string())?;

    if setting("DUCKUTILS_EMAIL").is_none() || setting("DUCKUTILS_PASSWORD").is_none() {
        if !std::io::stdin().is_terminal() {
            return Err(format!(
                "{MISSING_CREDENTIALS}\nSet DUCKUTILS_EMAIL and DUCKUTILS_PASSWORD, or run in a terminal."
            ));
        }
        eprintln!(
            "Sign in to Duckutils ({url}). Files the assistant reads are sent to that server."
        );
    }
    let email = ask("Email: ", "DUCKUTILS_EMAIL", false)?;
    let password = ask("Password: ", "DUCKUTILS_PASSWORD", true)?;
    let models = runtime
        .block_on(async {
            client.login(&email, &password).await?;
            client.models().await
        })
        .map_err(|e| format!("Could not sign in to Duckutils at {url}: {e:#}"))?;

    Ok(Session {
        runtime,
        client,
        models,
        conversations: Mutex::new(HashMap::new()),
    })
}

/// The backend model id for a `duckutils/...` model name.
fn model_id(models: &[Model], model: &str) -> Result<String, String> {
    let wanted = model.strip_prefix(PREFIX).unwrap_or(model);
    let found = if wanted == AUTO {
        models.iter().find(|m| m.is_default).or_else(|| models.first())
    } else {
        models.iter().find(|m| m.id == wanted)
    };
    found.map(|m| m.id.clone()).ok_or_else(|| {
        let available: Vec<String> = models.iter().map(|m| format!("{PREFIX}{}", m.id)).collect();
        format!(
            "The Duckutils backend does not offer '{model}'. Available: {}",
            available.join(", ")
        )
    })
}
