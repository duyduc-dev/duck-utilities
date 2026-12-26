//! Secrets in the system's store: the Keychain on macOS, the Credential Manager on Windows.

use keyring::{Entry, Error};

use crate::error::{CommandError, CommandResult};

/// The Credential Manager holds 2560 bytes of UTF-16 per entry, so a long text is split there.
const PART_CHARS: usize = if cfg!(windows) { 1200 } else { usize::MAX };
/// Starts the first entry of a split secret, followed by the number of further entries.
const SPLIT: &str = "\u{1}split:";

/// Where the text of one account is kept, so the splitting can be tested without the real store.
pub trait Store {
    fn read(&self, account: &str) -> CommandResult<Option<String>>;
    fn write(&self, account: &str, value: &str) -> CommandResult<()>;
    fn delete(&self, account: &str) -> CommandResult<()>;
}

pub struct Keychain {
    pub service: &'static str,
}

impl Keychain {
    fn entry(&self, account: &str) -> CommandResult<Entry> {
        Entry::new(self.service, account).map_err(CommandError::internal)
    }
}

impl Store for Keychain {
    fn read(&self, account: &str) -> CommandResult<Option<String>> {
        match self.entry(account)?.get_password() {
            Ok(value) => Ok(Some(value)),
            Err(Error::NoEntry) => Ok(None),
            Err(error) => Err(CommandError::internal(error)),
        }
    }

    fn write(&self, account: &str, value: &str) -> CommandResult<()> {
        self.entry(account)?.set_password(value).map_err(CommandError::internal)
    }

    fn delete(&self, account: &str) -> CommandResult<()> {
        match self.entry(account)?.delete_credential() {
            Ok(()) | Err(Error::NoEntry) => Ok(()),
            Err(error) => Err(CommandError::internal(error)),
        }
    }
}

fn part_account(account: &str, number: usize) -> String {
    format!("{account}.{number}")
}

/// How many further entries the first one points to.
fn further(first: Option<&str>) -> usize {
    first
        .and_then(|value| value.strip_prefix(SPLIT)?.parse().ok())
        .unwrap_or(0)
}

pub fn load(store: &impl Store, account: &str) -> CommandResult<Option<String>> {
    let Some(first) = store.read(account)? else {
        return Ok(None);
    };
    let count = further(Some(&first));
    if count == 0 {
        return Ok(Some(first));
    }
    let mut value = String::new();
    for number in 1..=count {
        match store.read(&part_account(account, number))? {
            Some(part) => value.push_str(&part),
            None => return Ok(None),
        }
    }
    Ok(Some(value))
}

pub fn save(store: &impl Store, account: &str, value: &str) -> CommandResult<()> {
    save_split(store, account, value, PART_CHARS)
}

fn save_split(store: &impl Store, account: &str, value: &str, part_chars: usize) -> CommandResult<()> {
    remove(store, account)?;
    let chars: Vec<char> = value.chars().collect();
    if chars.len() <= part_chars {
        return store.write(account, value);
    }
    let parts: Vec<String> = chars.chunks(part_chars).map(|part| part.iter().collect()).collect();
    for (index, part) in parts.iter().enumerate() {
        store.write(&part_account(account, index + 1), part)?;
    }
    store.write(account, &format!("{SPLIT}{}", parts.len()))
}

pub fn remove(store: &impl Store, account: &str) -> CommandResult<()> {
    let count = further(store.read(account)?.as_deref());
    store.delete(account)?;
    for number in 1..=count {
        store.delete(&part_account(account, number))?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use std::{cell::RefCell, collections::HashMap};

    use super::*;

    #[derive(Default)]
    struct Memory(RefCell<HashMap<String, String>>);

    impl Store for Memory {
        fn read(&self, account: &str) -> CommandResult<Option<String>> {
            Ok(self.0.borrow().get(account).cloned())
        }
        fn write(&self, account: &str, value: &str) -> CommandResult<()> {
            self.0.borrow_mut().insert(account.into(), value.into());
            Ok(())
        }
        fn delete(&self, account: &str) -> CommandResult<()> {
            self.0.borrow_mut().remove(account);
            Ok(())
        }
    }

    #[test]
    fn a_long_secret_is_split_read_back_and_removed_whole() {
        let store = Memory::default();
        let value = "tok\u{e9}n-".repeat(10);
        save_split(&store, "session", &value, 7).unwrap();
        assert!(store.0.borrow().len() > 2);
        assert_eq!(load(&store, "session").unwrap().as_deref(), Some(value.as_str()));

        save_split(&store, "session", "short", 7).unwrap();
        assert_eq!(store.0.borrow().len(), 1);
        assert_eq!(load(&store, "session").unwrap().as_deref(), Some("short"));

        save_split(&store, "session", &value, 7).unwrap();
        remove(&store, "session").unwrap();
        assert!(store.0.borrow().is_empty());
        assert_eq!(load(&store, "session").unwrap(), None);
    }
}
