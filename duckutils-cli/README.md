# Duckutils CLI

A Rust terminal client for Duckutils, inspired by coding-assistant CLIs. It connects to the Duckutils backend, not directly to a model provider or the internal agent service.

## Run

Start the Duckutils backend and agent using the repository instructions, then:

```sh
cargo run --manifest-path duckutils-cli/Cargo.toml -- --workspace .
```

Sign in with a Duckutils email and password. Tokens are held in memory only; sign in again on the next run. Use `--api-url https://your-server/api` for a remote backend, `--model MODEL_ID` to select a model, or `--conversation ID` to continue a conversation. Type `/quit` to exit.

## Workspace access

When the server supports the CLI tool bridge, it can request file reads, directory listings, and text replacements under the selected workspace. Edits require interactive confirmation. Local commands are currently denied; they are not executed. Client tools are subject to server support and may not work against older Duckutils versions.

File content supplied to the assistant can be sent to the configured model provider. Treat tool requests and generated changes as untrusted and review them before approval. This is not a sandbox. The CLI blocks common secret paths but cannot identify every sensitive file. HTTPS is required for non-local backends. Never run it in a workspace containing files you cannot share with the assistant.

## Development

```sh
cargo test --manifest-path duckutils-cli/Cargo.toml
```
