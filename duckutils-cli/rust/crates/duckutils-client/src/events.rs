//! What the backend streams for one reply.

use serde::Deserialize;
use serde_json::Value;

/// Metadata for a file attached to a completed assistant message.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Attachment {
    pub id: String,
    pub file_name: String,
    pub content_type: String,
    pub size_bytes: u64,
}

/// One event of the reply stream. The server is not trusted: every field is read defensively.
#[derive(Debug, Clone, PartialEq)]
pub enum Event {
    /// The reply began. The id is the one to answer client tool calls with.
    MessageStarted { assistant_message_id: String },
    /// A piece of the answer.
    Delta { text: String },
    /// A piece of the model's reasoning.
    Thinking { text: String },
    /// A tool that runs on the server was called.
    ToolCall { tool: String, args: Value },
    /// A tool that runs on the server finished.
    ToolResult {
        tool: String,
        ok: bool,
        result: String,
    },
    /// The server asks this machine to run a tool: the user must approve what changes anything.
    ClientToolCall {
        call_id: String,
        tool: String,
        args: Value,
        timeout_seconds: u64,
    },
    /// The assistant asks the user to pick one option; the reply ends after it.
    Question {
        question: String,
        options: Vec<String>,
    },
    /// A document the assistant made or changed.
    Artifact { title: String, action: String },
    /// The conversation got a title.
    Title { title: String },
    /// The reply failed.
    Error { message: String },
    /// The reply is complete.
    Completed { attachments: Vec<Attachment> },
    /// Anything else (progress of a step, a newer event): nothing to show.
    Other { name: String },
}

fn text(value: &Value, key: &str) -> String {
    value
        .get(key)
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_owned()
}

impl Event {
    /// The event of a server-sent event. A malformed payload is an error, not a silently dropped event.
    pub fn parse(name: &str, data: &str) -> Result<Event, serde_json::Error> {
        let value: Value = serde_json::from_str(data)?;
        Ok(match name {
            "message_started" => Event::MessageStarted {
                assistant_message_id: text(&value, "assistantMessageId"),
            },
            "delta" => Event::Delta {
                text: text(&value, "text"),
            },
            "thinking" => Event::Thinking {
                text: text(&value, "text"),
            },
            "tool_call" => Event::ToolCall {
                tool: text(&value, "tool"),
                args: value.get("args").cloned().unwrap_or(Value::Null),
            },
            "tool_result" => Event::ToolResult {
                tool: text(&value, "tool"),
                ok: value.get("ok").and_then(Value::as_bool).unwrap_or(true),
                result: text(&value, "result"),
            },
            "client_tool_call" => Event::ClientToolCall {
                call_id: text(&value, "callId"),
                tool: text(&value, "tool"),
                args: value.get("args").cloned().unwrap_or(Value::Null),
                timeout_seconds: value
                    .get("timeoutSeconds")
                    .and_then(Value::as_u64)
                    .unwrap_or(0),
            },
            "question" => Event::Question {
                question: text(&value, "question"),
                options: value
                    .get("options")
                    .and_then(Value::as_array)
                    .map(|items| {
                        items
                            .iter()
                            .filter_map(Value::as_str)
                            .map(str::to_owned)
                            .collect()
                    })
                    .unwrap_or_default(),
            },
            "artifact" => Event::Artifact {
                title: value
                    .pointer("/artifact/title")
                    .and_then(Value::as_str)
                    .unwrap_or_default()
                    .to_owned(),
                action: value
                    .pointer("/artifact/action")
                    .and_then(Value::as_str)
                    .unwrap_or_default()
                    .to_owned(),
            },
            "title" => Event::Title {
                title: text(&value, "title"),
            },
            "error" => Event::Error {
                message: text(&value, "message"),
            },
            "completed" => Event::Completed {
                attachments: value
                    .pointer("/assistantMessage/attachments")
                    .and_then(Value::as_array)
                    .map(|items| {
                        items
                            .iter()
                            .filter_map(|item| serde_json::from_value(item.clone()).ok())
                            .collect()
                    })
                    .unwrap_or_default(),
            },
            other => Event::Other {
                name: other.to_owned(),
            },
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_events_of_a_reply_are_read_from_their_payloads() {
        let parse = |name, data| Event::parse(name, data).unwrap();

        assert_eq!(
            parse(
                "message_started",
                r#"{"userMessage":{},"assistantMessageId":"abc-1"}"#
            ),
            Event::MessageStarted {
                assistant_message_id: "abc-1".into()
            }
        );
        assert_eq!(
            parse("delta", r#"{"text":"Xin chào"}"#),
            Event::Delta {
                text: "Xin chào".into()
            }
        );
        assert_eq!(
            parse(
                "client_tool_call",
                r#"{"callId":"c1","tool":"read_file","args":{"path":"a.txt"},"timeoutSeconds":300}"#
            ),
            Event::ClientToolCall {
                call_id: "c1".into(),
                tool: "read_file".into(),
                args: serde_json::json!({"path": "a.txt"}),
                timeout_seconds: 300,
            }
        );
        assert_eq!(
            parse("question", r#"{"question":"Which?","options":["a","b"]}"#),
            Event::Question {
                question: "Which?".into(),
                options: vec!["a".into(), "b".into()]
            }
        );
        assert_eq!(
            parse(
                "artifact",
                r#"{"artifact":{"id":"1","title":"Plan","action":"created"}}"#
            ),
            Event::Artifact {
                title: "Plan".into(),
                action: "created".into()
            }
        );
        assert_eq!(
            parse("completed", r#"{"assistantMessage":{}}"#),
            Event::Completed {
                attachments: vec![]
            }
        );
        assert_eq!(
            parse(
                "completed",
                r#"{"assistantMessage":{"attachments":[{"id":"abc-1","fileName":"screenshot.png","contentType":"image/png","sizeBytes":42,"kind":"IMAGE"}]}}"#
            ),
            Event::Completed {
                attachments: vec![Attachment {
                    id: "abc-1".into(),
                    file_name: "screenshot.png".into(),
                    content_type: "image/png".into(),
                    size_bytes: 42
                }]
            }
        );
        assert_eq!(
            parse("tool_step", "{}"),
            Event::Other {
                name: "tool_step".into()
            }
        );
    }

    #[test]
    fn a_payload_that_is_not_json_is_an_error() {
        assert!(Event::parse("delta", "not json").is_err());
    }
}
