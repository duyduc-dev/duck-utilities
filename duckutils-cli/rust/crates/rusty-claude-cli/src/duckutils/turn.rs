//! One reply of the backend, played to duckutils as if it came from a model.
//!
//! The server keeps a reply open while it waits for a tool. So a tool request ends duckutils's current
//! model call with a `tool_use`, and duckutils's next call sends the result and reads on.

use std::collections::HashSet;
use std::io::Write;

use duckutils_client::{Event, EventStream, ToolResult, ToolStatus};
use runtime::{
    ApiRequest, AssistantEvent, ContentBlock, ConversationMessage, MessageRole, RuntimeError,
    TurnInterruptSignal,
};

use super::{tools, Session};
use crate::render::{MarkdownStreamState, TerminalRenderer};

/// The reply that waits for the result of a tool.
struct Waiting {
    stream: EventStream,
    conversation: String,
    message_id: String,
    call_id: String,
    answered: HashSet<String>,
}

/// The state of the provider between two model calls of one turn.
pub(crate) struct Turn {
    model: String,
    waiting: Option<Waiting>,
}

fn failed(error: impl std::fmt::Display) -> RuntimeError {
    RuntimeError::new(format!("{error:#}"))
}

/// What the user wrote since the last answer.
fn user_text(messages: &[ConversationMessage]) -> String {
    let mut parts: Vec<&str> = messages
        .iter()
        .rev()
        .take_while(|m| m.role == MessageRole::User)
        .flat_map(|m| m.blocks.iter().rev())
        .filter_map(|block| match block {
            ContentBlock::Text { text } => Some(text.as_str()),
            _ => None,
        })
        .collect();
    parts.reverse();
    parts.join("\n\n")
}

fn tool_result(messages: &[ConversationMessage], call_id: &str) -> Option<ToolResult> {
    let block = messages
        .last()?
        .blocks
        .iter()
        .find_map(|block| match block {
            ContentBlock::ToolResult {
                tool_use_id,
                output,
                is_error,
                ..
            } if tool_use_id == call_id => Some((output, *is_error)),
            _ => None,
        })?;
    let (output, is_error) = block;
    let status = match is_error {
        false => ToolStatus::Ok,
        true if output.contains("denied") => ToolStatus::Denied,
        true => ToolStatus::Error,
    };
    Some(ToolResult::new(call_id, status, output.clone()))
}

/// Writes the reply to the terminal and collects it for duckutils.
struct Output<'a> {
    out: &'a mut dyn Write,
    renderer: TerminalRenderer,
    markdown: MarkdownStreamState,
    events: Vec<AssistantEvent>,
}

impl Output<'_> {
    fn write(&mut self, text: &str) -> Result<(), RuntimeError> {
        write!(self.out, "{text}")
            .and_then(|()| self.out.flush())
            .map_err(failed)
    }

    fn text(&mut self, text: String) -> Result<(), RuntimeError> {
        if text.is_empty() {
            return Ok(());
        }
        if let Some(rendered) = self.markdown.push(&self.renderer, &text) {
            self.write(&rendered)?;
        }
        self.events.push(AssistantEvent::TextDelta(text));
        Ok(())
    }

    /// A line about what happens on the server: shown, not part of the answer.
    fn note(&mut self, note: &str) -> Result<(), RuntimeError> {
        self.flush()?;
        self.write(&format!("\n· {note}\n"))
    }

    fn flush(&mut self) -> Result<(), RuntimeError> {
        if let Some(rendered) = self.markdown.flush(&self.renderer) {
            self.write(&rendered)?;
        }
        Ok(())
    }

    fn finish(mut self) -> Result<Vec<AssistantEvent>, RuntimeError> {
        self.flush()?;
        // duckutils refuses an empty reply, which a turn that ends right after a tool can be
        if self.events.is_empty() {
            self.events.push(AssistantEvent::TextDelta("\n".to_owned()));
        }
        self.events.push(AssistantEvent::MessageStop);
        Ok(self.events)
    }
}

impl Turn {
    /// Signs in if this process has not yet, and checks the model.
    pub(crate) fn new(model: &str) -> Result<Self, String> {
        let session = super::session()?;
        Ok(Self {
            model: super::model_id(&session.models, model)?,
            waiting: None,
        })
    }

    /// The next part of the reply, up to a tool request or the end.
    pub(crate) fn stream(
        &mut self,
        duckutils_session: &str,
        request: &ApiRequest,
        out: &mut dyn Write,
        interrupt: Option<TurnInterruptSignal>,
    ) -> Result<Vec<AssistantEvent>, RuntimeError> {
        let session = super::session().map_err(failed)?;
        session.runtime.block_on(async {
            let reply = self.reply(session, duckutils_session, request, out);
            let Some(interrupt) = interrupt else {
                return reply.await;
            };
            tokio::select! {
                result = reply => result,
                () = async {
                    while !interrupt.is_interrupted() {
                        tokio::time::sleep(std::time::Duration::from_millis(50)).await;
                    }
                } => Err(RuntimeError::new("request interrupted by user")),
            }
        })
    }

    /// Sends what duckutils has for the server: a tool result, or a new message of the user.
    async fn resume(
        &mut self,
        session: &Session,
        duckutils_session: &str,
        request: &ApiRequest,
    ) -> Result<Waiting, RuntimeError> {
        if let Some(waiting) = self.waiting.take() {
            if let Some(result) = tool_result(&request.messages, &waiting.call_id) {
                session
                    .client
                    .submit_tool_result(&waiting.conversation, &waiting.message_id, &result)
                    .await
                    .map_err(failed)?;
                return Ok(waiting);
            }
        }

        let content = user_text(&request.messages);
        if content.trim().is_empty() {
            return Err(RuntimeError::new("There is no message to send."));
        }
        let known = session
            .conversations
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
            .get(duckutils_session)
            .cloned();
        let conversation = match known {
            Some(id) => id,
            None => {
                let id = session.client.create_conversation().await.map_err(failed)?;
                session
                    .conversations
                    .lock()
                    .unwrap_or_else(std::sync::PoisonError::into_inner)
                    .insert(duckutils_session.to_owned(), id.clone());
                id
            }
        };
        let stream = session
            .client
            .send_message(&conversation, &self.model, &content, &tools::OFFERED)
            .await
            .map_err(failed)?;
        Ok(Waiting {
            stream,
            conversation,
            message_id: String::new(),
            call_id: String::new(),
            answered: HashSet::new(),
        })
    }

    async fn reply(
        &mut self,
        session: &Session,
        duckutils_session: &str,
        request: &ApiRequest,
        out: &mut dyn Write,
    ) -> Result<Vec<AssistantEvent>, RuntimeError> {
        let mut state = self.resume(session, duckutils_session, request).await?;
        let workspace = std::env::current_dir()
            .and_then(|dir| dir.canonicalize())
            .map_err(failed)?;
        let mut output = Output {
            out,
            renderer: TerminalRenderer::new(),
            markdown: MarkdownStreamState::default(),
            events: Vec::new(),
        };

        loop {
            let Some(event) = state.stream.next().await.map_err(failed)? else {
                return Err(RuntimeError::new("The reply ended before it was complete."));
            };
            match event {
                Event::MessageStarted {
                    assistant_message_id,
                } => state.message_id = assistant_message_id,
                Event::Delta { text } => output.text(text)?,
                Event::ToolCall { tool, .. } => output.note(&format!("Server tool: {tool}"))?,
                Event::ClientToolCall {
                    call_id,
                    tool,
                    args,
                    ..
                } => {
                    if state.message_id.is_empty()
                        || call_id.is_empty()
                        || !state.answered.insert(call_id.clone())
                    {
                        return Err(RuntimeError::new("The server sent an invalid tool call."));
                    }
                    match tools::translate(&workspace, &tool, &args) {
                        Ok((name, input)) => {
                            let input = input.to_string();
                            output.flush()?;
                            output.write(&format!(
                                "\n{}\n",
                                crate::format_tool_call_start(name, &input)
                            ))?;
                            output.events.push(AssistantEvent::ToolUse {
                                id: call_id.clone(),
                                name: name.to_owned(),
                                input,
                            });
                            state.call_id = call_id;
                            self.waiting = Some(state);
                            return output.finish();
                        }
                        Err(refusal) => {
                            output.note(&format!("Refused {tool}: {refusal}"))?;
                            let result = ToolResult::new(call_id, ToolStatus::Error, refusal);
                            session
                                .client
                                .submit_tool_result(&state.conversation, &state.message_id, &result)
                                .await
                                .map_err(failed)?;
                        }
                    }
                }
                Event::Question { options, .. } => {
                    // the question itself came as text; the options are only here
                    let list: Vec<String> = options.iter().map(|o| format!("- {o}")).collect();
                    if !list.is_empty() {
                        output.text(format!("\n\n{}\n", list.join("\n")))?;
                    }
                }
                Event::Artifact { title, action } => {
                    output.note(&format!(
                        "Document {action}: {title} (open it in Duckutils)"
                    ))?;
                }
                Event::Error { message } => return Err(RuntimeError::new(message)),
                Event::Completed { attachments } => {
                    for attachment in attachments {
                        output.note(&format!(
                            "Attachment: {} (open it in Duckutils)",
                            attachment.file_name
                        ))?;
                    }
                    return output.finish();
                }
                Event::ToolResult { .. }
                | Event::Thinking { .. }
                | Event::Title { .. }
                | Event::Other { .. } => {}
            }
        }
    }
}
