use std::{
    collections::{HashMap, VecDeque},
    sync::Mutex,
};

use tokio_util::sync::CancellationToken;

use crate::error::{CommandError, CommandResult};

/// How many cancels of unknown ids are remembered.
const EARLY: usize = 64;

#[derive(Default)]
struct Inner {
    running: HashMap<String, CancellationToken>,
    /// Cancelled before the call was registered: commands run in parallel, so the cancel can come first.
    early: VecDeque<String>,
}

/// The calls that can be cancelled, by the webview's request id.
#[derive(Default)]
pub struct Cancels(Mutex<Inner>);

impl Cancels {
    fn inner(&self) -> std::sync::MutexGuard<'_, Inner> {
        self.0.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    pub fn cancel(&self, id: &str) {
        let mut inner = self.inner();
        match inner.running.get(id) {
            Some(token) => token.cancel(),
            None => {
                inner.early.push_back(id.to_string());
                if inner.early.len() > EARLY {
                    inner.early.pop_front();
                }
            }
        }
    }

    /// Runs `work` until it ends or `cancel(id)` is called; dropping it closes its connection.
    pub async fn run<T>(&self, id: &str, work: impl Future<Output = CommandResult<T>>) -> CommandResult<T> {
        let token = CancellationToken::new();
        {
            let mut inner = self.inner();
            if let Some(at) = inner.early.iter().position(|early| early == id) {
                inner.early.remove(at);
                return Err(CommandError::Aborted);
            }
            inner.running.insert(id.to_string(), token.clone());
        }
        let result = tokio::select! {
            biased;
            () = token.cancelled() => Err(CommandError::Aborted),
            result = work => result,
        };
        self.inner().running.remove(id);
        result
    }
}
