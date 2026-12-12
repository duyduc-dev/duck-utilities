//! Duckutils mode: Claurst's terminal UI, driven by the Duckutils backend.
//!
//! The backend owns the conversation and the agent loop. This side signs in, sends what the user types, shows the
//! reply, and runs the tools the server asks for on this machine, each behind the user's approval.

pub mod commands;
pub mod local_tools;
pub mod turn;

use std::io::{BufRead, Write};
use std::path::PathBuf;
use std::sync::Mutex;

use anyhow::{anyhow, bail, Context, Result};
use clap::Parser;
use duckutils_client::{Client, Model};

/// The options of `duckutils`. Options of the local Claurst agent are not here: the backend runs the agent.
#[derive(Parser, Debug)]
#[command(name = "duckutils", version, about = "Terminal assistant for Duckutils, built on Claurst")]
pub struct Args {
    /// Duckutils backend API URL (HTTPS is required except on this machine)
    #[arg(long, env = "DUCKUTILS_API_URL", default_value = "http://localhost:8080/api")]
    pub api_url: String,
    /// Continue an existing conversation
    #[arg(long)]
    pub conversation: Option<String>,
    /// Model id; the first available model by default
    #[arg(long)]
    pub model: Option<String>,
    /// The folder the assistant may read and change
    #[arg(long, default_value = ".")]
    pub workspace: PathBuf,
}

struct State {
    conversation: String,
    model: String,
}

/// The signed-in connection and the conversation of this run.
pub struct Backend {
    pub client: Client,
    pub api_url: String,
    pub workspace: PathBuf,
    pub models: Vec<Model>,
    pub history: Option<duckutils_client::Conversation>,
    state: Mutex<State>,
}

impl Backend {
    #[cfg(test)]
    pub(crate) fn for_test(client: Client, api_url: String, workspace: PathBuf, conversation: &str) -> Backend {
        Backend {
            client,
            api_url,
            workspace,
            models: vec![Model { id: "m1".into(), name: "One".into(), note: None }],
            history: None,
            state: Mutex::new(State { conversation: conversation.into(), model: "m1".into() }),
        }
    }

    pub fn conversation(&self) -> String {
        self.state.lock().unwrap_or_else(|e| e.into_inner()).conversation.clone()
    }

    pub fn model(&self) -> String {
        self.state.lock().unwrap_or_else(|e| e.into_inner()).model.clone()
    }

    /// Restores server text in the TUI without creating a local conversation journal.
    pub fn restore_history(&self, app: &mut claurst_tui::App) {
        if let Some(history) = &self.history {
            let messages = history.messages.iter().map(|message| match message.role {
                duckutils_client::MessageRole::User => claurst_core::types::Message::user(&message.content),
                duckutils_client::MessageRole::Assistant => claurst_core::types::Message::assistant(&message.content),
            }).collect();
            app.replace_messages(messages);
            app.session_title = Some(history.title.clone());
        }
    }

    /// Switches to a model the backend offers.
    pub fn set_model(&self, id: &str) -> Result<()> {
        if !self.models.iter().any(|model| model.id == id) {
            bail!("Unknown model '{id}'. Available: {}", self.models.iter().map(|m| m.id.as_str()).collect::<Vec<_>>().join(", "));
        }
        self.state.lock().unwrap_or_else(|e| e.into_inner()).model = id.to_owned();
        Ok(())
    }

    /// Starts a new conversation on the server and makes it the current one.
    pub async fn new_conversation(&self) -> Result<String> {
        let id = self.client.create_conversation().await?;
        self.state.lock().unwrap_or_else(|e| e.into_inner()).conversation = id.clone();
        Ok(id)
    }
}

#[cfg(test)]
mod history_tests {
    use super::*;
    use claurst_core::types::Role;

    #[test]
    fn restores_ordered_messages_and_title_to_the_tui() {
        let mut backend = Backend::for_test(Client::new("http://localhost/api").unwrap(), String::new(), PathBuf::from("."), "c-1");
        backend.history = Some(duckutils_client::Conversation {
            id: "c-1".into(),
            title: "Earlier chat".into(),
            messages: vec![
                duckutils_client::ConversationMessage { role: duckutils_client::MessageRole::User, content: "question".into() },
                duckutils_client::ConversationMessage { role: duckutils_client::MessageRole::Assistant, content: "answer".into() },
            ],
        });
        let mut app = claurst_tui::App::new(Default::default(), claurst_core::cost::CostTracker::new());
        backend.restore_history(&mut app);
        assert_eq!(app.session_title.as_deref(), Some("Earlier chat"));
        assert_eq!(app.messages.len(), 2);
        assert_eq!(app.messages[0].role, Role::User);
        assert_eq!(app.messages[0].get_all_text(), "question");
        assert_eq!(app.messages[1].role, Role::Assistant);
        assert_eq!(app.messages[1].get_all_text(), "answer");
    }
}

/// Reads a line from the terminal, off the async threads.
async fn prompt(label: &'static str, secret: bool) -> Result<String> {
    tokio::task::spawn_blocking(move || -> Result<String> {
        if secret {
            return Ok(rpassword::prompt_password(label)?);
        }
        print!("{label}");
        std::io::stdout().flush()?;
        let mut line = String::new();
        if std::io::stdin().lock().read_line(&mut line)? == 0 {
            bail!("No input: sign in from a terminal.");
        }
        Ok(line.trim().to_owned())
    })
    .await?
}

/// Signs in (the password is asked for here, kept nowhere) and picks the model and the conversation.
pub async fn connect(args: &Args) -> Result<Backend> {
    let workspace = args.workspace.canonicalize().context("Cannot access the workspace")?;
    if !workspace.is_dir() {
        bail!("The workspace must be a folder");
    }
    let client = Client::new(&args.api_url)?;

    println!("Duckutils · workspace {}", workspace.display());
    println!(
        "Files the assistant reads may be shared with the model provider. Commands you approve run with your own \
         permissions and are not sandboxed."
    );
    let email = prompt("Email: ", false).await?;
    let password = prompt("Password: ", true).await?;
    client.login(&email, &password).await.map_err(|e| anyhow!("Could not sign in: {e}"))?;

    let models = client.models().await?;
    let model = match &args.model {
        Some(id) if models.iter().any(|model| &model.id == id) => id.clone(),
        Some(id) => bail!("Unknown model '{id}'. Available: {}", models.iter().map(|m| m.id.as_str()).collect::<Vec<_>>().join(", ")),
        None => models.first().context("The backend offers no models")?.id.clone(),
    };
    let (conversation, history) = match &args.conversation {
        Some(id) => {
            let history = client.conversation(id).await.context("Could not load the conversation")?;
            (id.clone(), Some(history))
        }
        None => (client.create_conversation().await?, None),
    };
    Ok(Backend { client, api_url: args.api_url.clone(), workspace, models, history, state: Mutex::new(State { conversation, model }) })
}
