//! Client for the Duckutils backend: sign-in, conversations, the reply stream and tool results.

mod client;
mod events;
mod sse;

pub use client::{api_url, Client, EventStream, Model, ToolResult, ToolStatus};
pub use events::{Attachment, Event};
