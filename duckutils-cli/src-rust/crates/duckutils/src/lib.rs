//! Client for the Duckutils backend.
//!
//! The backend owns the conversation and the agent loop. This crate only talks to it: it signs in, lists the
//! models, starts conversations, streams a reply as [`Event`]s and answers the tool calls the server asks this
//! machine to run. It knows nothing about the terminal.

mod client;
mod events;
mod sse;

pub use client::{api_url, Client, Conversation, ConversationMessage, EventStream, MessageRole, Model, ToolResult, ToolStatus};
pub use events::Event;
