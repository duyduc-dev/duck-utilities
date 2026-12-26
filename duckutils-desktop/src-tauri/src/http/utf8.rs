/// Turns byte chunks into text without splitting a character across two chunks.
#[derive(Default)]
pub struct Utf8Chunker {
    held: Vec<u8>,
    started: bool,
}

impl Utf8Chunker {
    /// The text that is complete so far; bytes that are not UTF-8 become U+FFFD.
    pub fn push(&mut self, chunk: &[u8]) -> String {
        self.held.extend_from_slice(chunk);
        let mut text = String::new();
        let mut used = 0;
        loop {
            match std::str::from_utf8(&self.held[used..]) {
                Ok(valid) => {
                    text.push_str(valid);
                    used = self.held.len();
                    break;
                }
                Err(error) => {
                    let end = used + error.valid_up_to();
                    text.push_str(&String::from_utf8_lossy(&self.held[used..end]));
                    used = end;
                    // no length: the last character is cut off and waits for the next chunk
                    let Some(bad) = error.error_len() else { break };
                    text.push('\u{fffd}');
                    used += bad;
                }
            }
        }
        self.held.drain(..used);
        self.drop_mark(text)
    }

    /// What is left when the stream ends.
    pub fn finish(&mut self) -> String {
        let rest = String::from_utf8_lossy(&std::mem::take(&mut self.held)).into_owned();
        self.drop_mark(rest)
    }

    /// The byte order mark at the start is not part of the text.
    fn drop_mark(&mut self, text: String) -> String {
        if self.started || text.is_empty() {
            return text;
        }
        self.started = true;
        text.strip_prefix('\u{feff}').map_or(text.clone(), str::to_string)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn never_splits_a_character() {
        let bytes = "a\u{e9}\u{1f986}z".as_bytes();
        let mut chunker = Utf8Chunker::default();
        let mut text = String::new();
        for byte in bytes {
            let part = chunker.push(&[*byte]);
            assert!(!part.contains('\u{fffd}'));
            text.push_str(&part);
        }
        text.push_str(&chunker.finish());
        assert_eq!(text, "a\u{e9}\u{1f986}z");
    }

    #[test]
    fn replaces_bad_bytes_and_a_cut_end() {
        let mut chunker = Utf8Chunker::default();
        assert_eq!(chunker.push(&[b'a', 0xff, b'b', 0xc3]), "a\u{fffd}b");
        assert_eq!(chunker.finish(), "\u{fffd}");
    }
}
