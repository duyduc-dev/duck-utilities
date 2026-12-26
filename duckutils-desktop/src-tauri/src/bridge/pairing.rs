//! Who may use the bridge. A code of 8 characters, typed into the extension once, buys a token; the token is
//! an HMAC of a secret of 32 bytes and the extension's id, so nothing per extension has to be stored and a
//! new secret ends every token.

use std::fmt::Write;

use hmac::{Hmac, Mac};
use sha2::Sha256;

use crate::error::{CommandError, CommandResult};

/// Crockford's base32: no I, L, O or U to misread.
const ALPHABET: &[u8; 32] = b"0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const CODE_LENGTH: usize = 8;

/// What is kept between runs, as "<64 hex>:<code>".
#[derive(Debug, Clone, PartialEq)]
pub struct Pairing {
    secret: [u8; 32],
    pub code: String,
}

fn random<const N: usize>() -> CommandResult<[u8; N]> {
    let mut bytes = [0u8; N];
    getrandom::fill(&mut bytes).map_err(CommandError::internal)?;
    Ok(bytes)
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().fold(String::new(), |mut text, byte| {
        let _ = write!(text, "{byte:02x}");
        text
    })
}

fn unhex(text: &str) -> Option<[u8; 32]> {
    if text.len() != 64 || !text.is_ascii() {
        return None;
    }
    let mut bytes = [0u8; 32];
    for (index, byte) in bytes.iter_mut().enumerate() {
        *byte = u8::from_str_radix(&text[index * 2..index * 2 + 2], 16).ok()?;
    }
    Some(bytes)
}

fn mac(key: &[u8], message: &str) -> Hmac<Sha256> {
    let mut mac = <Hmac<Sha256> as Mac>::new_from_slice(key).expect("HMAC takes a key of any length");
    mac.update(message.as_bytes());
    mac
}

fn new_code() -> CommandResult<String> {
    // 32 divides 256, so every character is as likely as the others
    let bytes: [u8; CODE_LENGTH] = random()?;
    Ok(bytes
        .iter()
        .map(|byte| char::from(ALPHABET[usize::from(byte % 32)]))
        .collect())
}

/// What the user may have typed, as the code is written.
fn normalize(typed: &str) -> String {
    typed
        .chars()
        .filter(char::is_ascii_alphanumeric)
        .map(|c| match c.to_ascii_uppercase() {
            'O' => '0',
            'I' | 'L' => '1',
            other => other,
        })
        .collect()
}

impl Pairing {
    pub fn fresh() -> CommandResult<Self> {
        Ok(Self {
            secret: random()?,
            code: new_code()?,
        })
    }

    /// The same secret, so tokens keep working, with a code that was not used yet.
    pub fn with_new_code(&self) -> CommandResult<Self> {
        Ok(Self {
            secret: self.secret,
            code: new_code()?,
        })
    }

    pub fn parse(stored: &str) -> Option<Self> {
        let (secret, code) = stored.split_once(':')?;
        (code.len() == CODE_LENGTH).then_some(())?;
        Some(Self {
            secret: unhex(secret)?,
            code: code.to_string(),
        })
    }

    pub fn stored(&self) -> String {
        format!("{}:{}", hex(&self.secret), self.code)
    }

    fn token_mac(&self, extension_id: &str) -> Hmac<Sha256> {
        mac(&self.secret, &format!("token|{extension_id}"))
    }

    pub fn token(&self, extension_id: &str) -> String {
        hex(&self.token_mac(extension_id).finalize().into_bytes())
    }

    /// Compared in constant time.
    pub fn is_token(&self, extension_id: &str, token: &str) -> bool {
        unhex(token).is_some_and(|token| self.token_mac(extension_id).verify_slice(&token).is_ok())
    }

    /// Compared through an HMAC of both, so the time does not tell how much was right.
    pub fn is_code(&self, typed: &str) -> bool {
        let expected = mac(&self.secret, &self.code).finalize().into_bytes();
        mac(&self.secret, &normalize(typed)).verify_slice(&expected).is_ok()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn codes_and_tokens() {
        let pairing = Pairing::fresh().unwrap();
        assert_eq!(pairing.code.len(), CODE_LENGTH);
        assert!(pairing.code.bytes().all(|c| ALPHABET.contains(&c)));
        assert_eq!(Pairing::parse(&pairing.stored()), Some(pairing.clone()));
        assert_eq!(Pairing::parse("nonsense"), None);

        let token = pairing.token("a");
        assert!(pairing.is_token("a", &token));
        assert!(!pairing.is_token("b", &token) && !pairing.is_token("a", "zz"));
        assert!(!Pairing::fresh().unwrap().is_token("a", &token));
        assert!(pairing.with_new_code().unwrap().is_token("a", &token));
    }

    #[test]
    fn a_code_is_read_as_typed() {
        let pairing = Pairing {
            secret: [1; 32],
            code: "AB01CD11".into(),
        };
        assert!(pairing.is_code("ab01-cd11") && pairing.is_code(" ABOICDIL "));
        assert!(!pairing.is_code("AB01CD12") && !pairing.is_code(""));
    }
}
