use serde::Serialize;

/// Why a command rejected; a failed HTTP status is not one of these.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum CommandError {
    /// No answer: DNS, connect, TLS, timeout, or a body cut short.
    Network { message: String },
    /// Cancelled with `http_cancel`.
    Aborted,
    /// A bug or a failure on this side (Keychain, disk).
    Internal { message: String },
}

impl CommandError {
    pub fn internal(error: impl std::fmt::Display) -> Self {
        Self::Internal {
            message: error.to_string(),
        }
    }
}

impl From<reqwest::Error> for CommandError {
    fn from(error: reqwest::Error) -> Self {
        // the URL can carry a query with personal data; the cause says what went wrong
        let error = error.without_url();
        let mut message = error.to_string();
        let mut source = std::error::Error::source(&error);
        while let Some(cause) = source {
            message = format!("{message}: {cause}");
            source = cause.source();
        }
        Self::Network { message }
    }
}

pub type CommandResult<T> = Result<T, CommandError>;

impl std::fmt::Display for CommandError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{self:?}")
    }
}

impl std::error::Error for CommandError {}
