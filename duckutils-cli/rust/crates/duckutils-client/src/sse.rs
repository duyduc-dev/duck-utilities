//! Server-sent events: turns the bytes of a response, in any chunking, into events.

/// One event: its name (`event:` field) and its data (`data:` lines joined by newlines).
#[derive(Debug, PartialEq, Eq)]
pub struct SseEvent {
    pub name: String,
    pub data: String,
}

/// Feed it chunks with `push`; it gives back the events that are complete.
#[derive(Default)]
pub struct SseParser {
    buffer: Vec<u8>,
    name: String,
    data: Vec<String>,
}

/// A frame that never ends would grow without bound.
const MAX_BUFFERED_BYTES: usize = 8 * 1024 * 1024;

impl SseParser {
    pub fn push(&mut self, chunk: &[u8]) -> Result<Vec<SseEvent>, &'static str> {
        self.buffer.extend_from_slice(chunk);
        let mut events = Vec::new();

        while let Some(end) = self.buffer.iter().position(|byte| *byte == b'\n') {
            let mut line: Vec<u8> = self.buffer.drain(..=end).collect();
            line.pop(); // the \n
            if line.last() == Some(&b'\r') {
                line.pop();
            }
            let line = String::from_utf8_lossy(&line);
            self.line(&line, &mut events);
        }

        if self.buffer.len() > MAX_BUFFERED_BYTES {
            return Err("a server-sent event line is too long");
        }
        Ok(events)
    }

    fn line(&mut self, line: &str, events: &mut Vec<SseEvent>) {
        // an empty line ends the event
        if line.is_empty() {
            if !self.data.is_empty() {
                events.push(SseEvent {
                    name: std::mem::take(&mut self.name),
                    data: self.data.join("\n"),
                });
            }
            self.name.clear();
            self.data.clear();
        } else if line.starts_with(':') {
            // a comment (the server's keepalive)
        } else if let Some(value) = line.strip_prefix("event:") {
            self.name = value.strip_prefix(' ').unwrap_or(value).to_owned();
        } else if let Some(value) = line.strip_prefix("data:") {
            self.data
                .push(value.strip_prefix(' ').unwrap_or(value).to_owned());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn events_split_across_chunks_and_crlf_lines_are_read_whole() {
        let mut parser = SseParser::default();
        let mut events = parser.push(b"event: del").unwrap();
        events.extend(parser.push(b"ta\r\ndata: {\"text\":\"Xin ch").unwrap());
        assert!(events.is_empty());
        events.extend(
            parser
                .push("\u{e0}o\"}\r\n\r\n: keepalive\n\nevent: completed\ndata: {}\n\n".as_bytes())
                .unwrap(),
        );

        assert_eq!(
            events,
            vec![
                SseEvent {
                    name: "delta".into(),
                    data: "{\"text\":\"Xin chào\"}".into()
                },
                SseEvent {
                    name: "completed".into(),
                    data: "{}".into()
                },
            ]
        );
    }

    #[test]
    fn data_lines_are_joined_and_a_multibyte_character_may_be_split() {
        let bytes = "event: delta\ndata: a\ndata: \u{1f986}\n\n".as_bytes();
        let (first, second) = bytes.split_at(bytes.len() - 4); // inside the emoji
        let mut parser = SseParser::default();
        let mut events = parser.push(first).unwrap();
        events.extend(parser.push(second).unwrap());

        assert_eq!(
            events,
            vec![SseEvent {
                name: "delta".into(),
                data: "a\n\u{1f986}".into()
            }]
        );
    }

    #[test]
    fn a_line_without_end_is_refused_when_it_grows_too_long() {
        let mut parser = SseParser::default();
        let chunk = vec![b'x'; 1024 * 1024];
        let refused = (0..9).any(|_| parser.push(&chunk).is_err());
        assert!(refused);
    }
}
