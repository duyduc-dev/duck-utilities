//! One turn of the conversation: send the message, show the reply as it streams, run the tools the server asks for.

use std::collections::HashSet;
use std::io::Write;
use std::sync::Arc;
use std::time::Duration;

use claurst_api::streaming::{AnthropicStreamEvent, ContentDelta};
use claurst_core::error::ClaudeError;
use claurst_core::types::{Message, UsageInfo};
use claurst_query::{QueryEvent, QueryOutcome};
use claurst_tools::{Tool, ToolContext};
use duckutils_client::{Event, ToolResult, ToolStatus};
use tokio::sync::mpsc::UnboundedSender;
use tokio_util::sync::CancellationToken;

use super::local_tools::{self, OFFERED};
use super::Backend;

/// How long the server waits for a tool when it does not say.
const DEFAULT_TOOL_SECONDS: u64 = 300;
const MAX_TOOL_SECONDS: u64 = 3600;

fn fail(events: &UnboundedSender<QueryEvent>, message: String) -> QueryOutcome {
    let _ = events.send(QueryEvent::Error(message.clone()));
    QueryOutcome::Error(ClaudeError::Other(message))
}

/// Sends the last user message of `messages` to the backend and plays the reply into `events`, as the local agent
/// loop would, so the terminal UI needs no other path. The reply is added to `messages`.
pub async fn run_turn(
    backend: Arc<Backend>,
    messages: &mut Vec<Message>,
    tools: &[Box<dyn Tool>],
    ctx: &ToolContext,
    events: UnboundedSender<QueryEvent>,
    cancel: CancellationToken,
) -> QueryOutcome {
    // what the user wrote since the last answer (text typed during a turn is sent with the next one)
    let waiting: Vec<String> = messages.iter().rev().take_while(|m| m.role == claurst_core::types::Role::User).map(Message::get_all_text).collect();
    let content = waiting.into_iter().rev().collect::<Vec<_>>().join("\n\n");
    if messages.last().is_none_or(|m| m.role != claurst_core::types::Role::User) {
        return fail(&events, "There is no message to send.".into());
    }
    if content.trim().is_empty() {
        return fail(&events, "The message is empty. Pictures are not sent to the Duckutils backend.".into());
    }

    let conversation = backend.conversation();
    let mut stream = match backend.client.send_message(&conversation, &backend.model(), &content, &OFFERED).await {
        Ok(stream) => stream,
        Err(error) => return fail(&events, format!("{error:#}")),
    };

    let mut answer = String::new();
    let mut unflushed = false; // text shown but not yet closed as a message
    let mut message_id = String::new();
    let mut answered_calls = HashSet::new();
    let mut open_server_tools: Vec<(String, String)> = Vec::new(); // (id, tool)
    let mut server_tool_count = 0u32;

    loop {
        let next = tokio::select! {
            _ = cancel.cancelled() => return QueryOutcome::Cancelled,
            next = stream.next() => next,
        };
        let event = match next {
            Ok(Some(event)) => event,
            Ok(None) => return fail(&events, "The reply ended before it was complete.".into()),
            Err(error) => return fail(&events, format!("{error:#}")),
        };

        // a tool card goes after the text before it: close that text as a message first
        let closes_text = matches!(event, Event::ToolCall { .. } | Event::ClientToolCall { .. } | Event::Completed { .. });
        if closes_text && unflushed {
            let _ = events.send(QueryEvent::Stream(AnthropicStreamEvent::MessageStop));
            unflushed = false;
        }

        match event {
            Event::MessageStarted { assistant_message_id } => message_id = assistant_message_id,
            Event::Delta { text } => {
                answer.push_str(&text);
                unflushed = true;
                let _ =
                    events.send(QueryEvent::Stream(AnthropicStreamEvent::ContentBlockDelta { index: 0, delta: ContentDelta::TextDelta { text } }));
            }
            Event::Thinking { text } => {
                let _ = events.send(QueryEvent::Stream(AnthropicStreamEvent::ContentBlockDelta {
                    index: 0,
                    delta: ContentDelta::ThinkingDelta { thinking: text },
                }));
            }
            Event::ToolCall { tool, args } => {
                server_tool_count += 1;
                let id = format!("server-{server_tool_count}");
                open_server_tools.push((id.clone(), tool.clone()));
                let _ = events.send(QueryEvent::ToolStart { tool_name: tool, tool_id: id, input_json: args.to_string() });
            }
            Event::ToolResult { tool, ok, result } => {
                // the call it answers is the last open one of that tool
                let position = open_server_tools.iter().rposition(|(_, name)| *name == tool);
                if let Some(position) = position {
                    let (id, _) = open_server_tools.remove(position);
                    let _ = events.send(QueryEvent::ToolEnd { tool_name: tool, tool_id: id, result, is_error: !ok });
                }
            }
            Event::ClientToolCall { call_id, tool, args, timeout_seconds } => {
                if message_id.is_empty() || call_id.is_empty() || !answered_calls.insert(call_id.clone()) {
                    return fail(&events, "The server sent an invalid tool call.".into());
                }
                let wait = Duration::from_secs(if timeout_seconds == 0 { DEFAULT_TOOL_SECONDS } else { timeout_seconds.min(MAX_TOOL_SECONDS) });
                let (status, output) = match local_tools::prepare(&backend.workspace, &tool, &args) {
                    Err(message) => {
                        let _ =
                            events.send(QueryEvent::ToolStart { tool_name: tool.clone(), tool_id: call_id.clone(), input_json: args.to_string() });
                        (ToolStatus::Error, message)
                    }
                    Ok(prepared) => {
                        // the transcript shows what is about to run, then the user is asked
                        let _ = events.send(QueryEvent::ToolStart {
                            tool_name: prepared.tool_name.to_owned(),
                            tool_id: call_id.clone(),
                            input_json: prepared.input.to_string(),
                        });
                        tokio::select! {
                            _ = cancel.cancelled() => return QueryOutcome::Cancelled,
                            result = tokio::time::timeout(wait, local_tools::execute(&prepared, tools, ctx)) => match result {
                                Ok(done) => done,
                                Err(_) => (ToolStatus::Error, "The tool took too long: it was stopped.".to_owned()),
                            },
                        }
                    }
                };
                let _ = events.send(QueryEvent::ToolEnd {
                    tool_name: tool,
                    tool_id: call_id.clone(),
                    result: output.clone(),
                    is_error: status != ToolStatus::Ok,
                });
                let result = ToolResult::new(call_id, status, output);
                if let Err(error) = backend.client.submit_tool_result(&conversation, &message_id, &result).await {
                    return fail(&events, format!("Could not give the tool result to the server: {error:#}"));
                }
            }
            Event::Question { options, .. } => {
                // the question itself came as text; the options are only here
                if !options.is_empty() {
                    let text = format!("\n\n{}", options.iter().map(|o| format!("- {o}")).collect::<Vec<_>>().join("\n"));
                    answer.push_str(&text);
                    unflushed = true;
                    let _ = events
                        .send(QueryEvent::Stream(AnthropicStreamEvent::ContentBlockDelta { index: 0, delta: ContentDelta::TextDelta { text } }));
                }
            }
            Event::Artifact { title, action } => {
                let _ = events.send(QueryEvent::Status(format!("Document {action}: {title} (open it in Duckutils)")));
            }
            Event::Error { message } => {
                return fail(&events, if message.is_empty() { "The reply failed.".into() } else { message });
            }
            Event::Completed { attachments } => {
                for attachment in attachments {
                    if attachment.content_type != "image/png" {
                        continue;
                    }
                    let saved = async {
                        const MAX_SCREENSHOT_BYTES: usize = 20 * 1024 * 1024;
                        if attachment.size_bytes > MAX_SCREENSHOT_BYTES as u64 {
                            anyhow::bail!("The screenshot is too large");
                        }
                        let content = backend.client.download_attachment(&attachment.id, MAX_SCREENSHOT_BYTES).await?;
                        if !content.starts_with(b"\x89PNG\r\n\x1a\n") {
                            anyhow::bail!("The attachment is not a PNG image");
                        }
                        let mut file = tempfile::Builder::new().prefix("duckutils-screenshot-").suffix(".png").tempfile()?;
                        file.write_all(&content)?;
                        let (_, path) = file.keep()?;
                        Ok::<_, anyhow::Error>(path)
                    };
                    let text = match tokio::select! {
                        _ = cancel.cancelled() => return QueryOutcome::Cancelled,
                        result = saved => result,
                    } {
                        Ok(path) => format!("\n\nScreenshot saved to: {}", path.display()),
                        Err(_) => "\n\nCould not save the screenshot attachment. Open the conversation in Duckutils to download it.".to_owned(),
                    };
                    answer.push_str(&text);
                    let _ = events
                        .send(QueryEvent::Stream(AnthropicStreamEvent::ContentBlockDelta { index: 0, delta: ContentDelta::TextDelta { text } }));
                    let _ = events.send(QueryEvent::Stream(AnthropicStreamEvent::MessageStop));
                }
                let _ = events.send(QueryEvent::TurnComplete { turn: 1, stop_reason: "end_turn".into(), usage: None });
                let message = Message::assistant(answer);
                messages.push(message.clone());
                return QueryOutcome::EndTurn { message, usage: UsageInfo::default() };
            }
            Event::Title { .. } | Event::Other { .. } => {}
        }
    }
}

#[cfg(test)]
mod tests {
    use std::sync::{Arc, Mutex};

    use claurst_core::permissions::PermissionDecision;
    use claurst_core::types::Role;
    use duckutils_client::Client;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;
    use tokio::sync::mpsc::unbounded_channel;

    use super::super::local_tools::testing::{setup, Setup};
    use super::*;

    /// A backend that answers the message with `stream`, and takes tool results. Returns its address and the
    /// requests it got: (path, body).
    async fn backend(stream: String) -> (String, Arc<Mutex<Vec<(String, String)>>>) {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://127.0.0.1:{}/api", listener.local_addr().unwrap().port());
        let seen = Arc::new(Mutex::new(Vec::new()));
        let log = seen.clone();
        tokio::spawn(async move {
            loop {
                let Ok((mut socket, _)) = listener.accept().await else {
                    return;
                };
                let (stream, log) = (stream.clone(), log.clone());
                tokio::spawn(async move {
                    let mut data = Vec::new();
                    let mut buffer = [0u8; 8192];
                    let (head, mut body) = loop {
                        let read = socket.read(&mut buffer).await.unwrap();
                        data.extend_from_slice(&buffer[..read]);
                        if let Some(end) = data.windows(4).position(|w| w == b"\r\n\r\n") {
                            break (String::from_utf8_lossy(&data[..end]).to_string(), data[end + 4..].to_vec());
                        }
                    };
                    let length = head
                        .lines()
                        .find_map(|l| l.to_ascii_lowercase().strip_prefix("content-length:").map(|v| v.trim().parse::<usize>().unwrap()))
                        .unwrap_or(0);
                    while body.len() < length {
                        let read = socket.read(&mut buffer).await.unwrap();
                        body.extend_from_slice(&buffer[..read]);
                    }
                    let path = head.lines().next().unwrap().split(' ').nth(1).unwrap().to_owned();
                    log.lock().unwrap().push((path.clone(), String::from_utf8_lossy(&body).to_string()));
                    let (kind, payload) = if path.ends_with("/messages") {
                        ("text/event-stream", stream.into_bytes())
                    } else if path.ends_with("/conversation-attachments/a-1") {
                        ("image/png", b"\x89PNG\r\n\x1a\nimage".to_vec())
                    } else {
                        ("application/json", br#"{"data":null}"#.to_vec())
                    };
                    let response =
                        format!("HTTP/1.1 200 OK\r\nContent-Type: {kind}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", payload.len());
                    socket.write_all(response.as_bytes()).await.unwrap();
                    socket.write_all(&payload).await.unwrap();
                });
            }
        });
        (url, seen)
    }

    fn sse(events: &[(&str, &str)]) -> String {
        events.iter().map(|(name, data)| format!("event: {name}\ndata: {data}\n\n")).collect()
    }

    struct Run {
        outcome: QueryOutcome,
        events: Vec<QueryEvent>,
        messages: Vec<Message>,
        requests: Vec<(String, String)>,
        setup: Setup,
    }

    async fn run(events: &[(&str, &str)], answer: PermissionDecision, prepare: impl FnOnce(&Setup)) -> Run {
        let setup = setup(answer);
        prepare(&setup);
        let (url, seen) = backend(sse(events)).await;
        let backend = Arc::new(Backend::for_test(Client::new(&url).unwrap(), url, setup.root.clone(), "conv-1"));
        let mut messages = vec![Message::user("Please look")];
        let (tx, mut rx) = unbounded_channel();

        let outcome = run_turn(backend, &mut messages, &setup.tools, &setup.ctx, tx, CancellationToken::new()).await;

        let mut collected = Vec::new();
        while let Ok(event) = rx.try_recv() {
            collected.push(event);
        }
        let requests = seen.lock().unwrap().clone();
        Run { outcome, events: collected, messages, requests, setup }
    }

    fn tool_result(run: &Run) -> serde_json::Value {
        let (_, body) = run.requests.iter().find(|(path, _)| path.ends_with("/tool-results")).expect("a tool result was sent");
        serde_json::from_str(body).unwrap()
    }

    const CALL: &str = r#"{"callId":"c1","tool":"read_file","args":{"path":"a.txt"},"timeoutSeconds":60}"#;

    #[tokio::test]
    async fn the_reply_streams_into_the_ui_and_a_tool_call_is_run_and_answered() {
        let run = run(
            &[
                ("message_started", r#"{"assistantMessageId":"m-1"}"#),
                ("delta", r#"{"text":"Looking"}"#),
                ("client_tool_call", CALL),
                ("delta", r#"{"text":" done"}"#),
                ("completed", "{}"),
            ],
            PermissionDecision::Allow,
            |s| std::fs::write(s.root.join("a.txt"), "hello").unwrap(),
        )
        .await;

        // the text before the tool is closed as a message, then the tool card, then the rest
        let shape: Vec<&str> = run
            .events
            .iter()
            .map(|e| match e {
                QueryEvent::Stream(AnthropicStreamEvent::ContentBlockDelta { .. }) => "text",
                QueryEvent::Stream(AnthropicStreamEvent::MessageStop) => "stop",
                QueryEvent::ToolStart { .. } => "tool-start",
                QueryEvent::ToolEnd { is_error: false, .. } => "tool-end",
                QueryEvent::TurnComplete { .. } => "turn-complete",
                _ => "other",
            })
            .collect();
        assert_eq!(shape, ["text", "stop", "tool-start", "tool-end", "text", "stop", "turn-complete"]);
        assert!(matches!(&run.events[2], QueryEvent::ToolStart { tool_name, tool_id, .. } if tool_name == "Read" && tool_id == "c1"));

        let result = tool_result(&run);
        assert_eq!(result["callId"], "c1");
        assert_eq!(result["status"], "ok");
        assert!(result["content"].as_str().unwrap().contains("hello"));
        assert!(run.requests.iter().any(|(path, _)| path == "/api/v1/conversations/conv-1/messages/m-1/tool-results"));

        let QueryOutcome::EndTurn { message, .. } = &run.outcome else { panic!("the turn did not end normally") };
        assert_eq!(message.get_all_text(), "Looking done");
        assert_eq!(run.messages.len(), 2);
        assert_eq!(run.messages[1].role, Role::Assistant);

        // what is sent: the user's text and the tools this machine offers
        let sent: serde_json::Value = serde_json::from_str(&run.requests[0].1).unwrap();
        assert_eq!(sent["content"], "Please look");
        assert_eq!(sent["clientTools"], serde_json::json!(["read_file", "list_files", "edit_file", "run_command"]));
    }

    #[tokio::test]
    async fn completed_screenshot_is_downloaded_and_the_saved_path_is_visible() {
        let completed = r#"{"assistantMessage":{"attachments":[{"id":"a-1","fileName":"../../unsafe.png","contentType":"image/png","sizeBytes":13,"kind":"IMAGE"}]}}"#;
        let run = run(&[("completed", completed)], PermissionDecision::Deny, |_| {}).await;
        let QueryOutcome::EndTurn { message, .. } = &run.outcome else { panic!("the turn did not complete") };
        let text = message.get_all_text();
        let path = text.trim().strip_prefix("Screenshot saved to: ").unwrap();
        assert_eq!(std::fs::read(path).unwrap(), b"\x89PNG\r\n\x1a\nimage");
        assert!(!path.contains("unsafe"));
        std::fs::remove_file(path).unwrap();
        assert!(run.requests.iter().any(|(path, _)| path == "/api/v1/conversation-attachments/a-1"));
    }

    #[tokio::test]
    async fn an_edit_the_user_refuses_is_reported_as_denied_and_changes_nothing() {
        let call = r#"{"callId":"c2","tool":"edit_file","args":{"path":"a.txt","old_text":"hello","new_text":"bye"},"timeoutSeconds":60}"#;
        let run = run(
            &[("message_started", r#"{"assistantMessageId":"m-1"}"#), ("client_tool_call", call), ("completed", "{}")],
            PermissionDecision::Deny,
            |s| std::fs::write(s.root.join("a.txt"), "hello").unwrap(),
        )
        .await;

        assert_eq!(tool_result(&run)["status"], "denied");
        assert_eq!(std::fs::read_to_string(run.setup.root.join("a.txt")).unwrap(), "hello");
        assert!(run.events.iter().any(|e| matches!(e, QueryEvent::ToolEnd { is_error: true, .. })));
        assert!(matches!(run.outcome, QueryOutcome::EndTurn { .. }));
    }

    #[tokio::test]
    async fn a_request_that_is_not_allowed_never_reaches_a_tool_and_the_reply_goes_on() {
        let call = r#"{"callId":"c3","tool":"read_file","args":{"path":"/etc/passwd"},"timeoutSeconds":60}"#;
        let run = run(
            &[("message_started", r#"{"assistantMessageId":"m-1"}"#), ("client_tool_call", call), ("completed", "{}")],
            PermissionDecision::Allow,
            |_| {},
        )
        .await;

        let result = tool_result(&run);
        assert_eq!(result["status"], "error");
        assert_eq!(result["content"], "The path must be relative to the workspace.");
        assert!(matches!(run.outcome, QueryOutcome::EndTurn { .. }));
    }

    #[tokio::test]
    async fn a_failed_reply_and_a_reply_that_just_stops_are_errors() {
        let failed = run(
            &[("message_started", r#"{"assistantMessageId":"m-1"}"#), ("error", r#"{"message":"The model is busy"}"#)],
            PermissionDecision::Allow,
            |_| {},
        )
        .await;
        assert!(matches!(&failed.outcome, QueryOutcome::Error(e) if e.to_string().contains("The model is busy")));
        assert!(failed.events.iter().any(|e| matches!(e, QueryEvent::Error(m) if m == "The model is busy")));

        let cut_off =
            run(&[("message_started", r#"{"assistantMessageId":"m-1"}"#), ("delta", r#"{"text":"Hi"}"#)], PermissionDecision::Allow, |_| {}).await;
        assert!(matches!(&cut_off.outcome, QueryOutcome::Error(e) if e.to_string().contains("ended before it was complete")));
        // the unfinished text is not kept as an answer
        assert_eq!(cut_off.messages.len(), 1);
    }

    #[tokio::test]
    async fn the_same_tool_call_cannot_be_asked_twice() {
        let run = run(
            &[("message_started", r#"{"assistantMessageId":"m-1"}"#), ("client_tool_call", CALL), ("client_tool_call", CALL), ("completed", "{}")],
            PermissionDecision::Allow,
            |s| std::fs::write(s.root.join("a.txt"), "hello").unwrap(),
        )
        .await;

        assert!(matches!(&run.outcome, QueryOutcome::Error(e) if e.to_string().contains("invalid tool call")));
        assert_eq!(run.requests.iter().filter(|(path, _)| path.ends_with("/tool-results")).count(), 1);
    }
}
