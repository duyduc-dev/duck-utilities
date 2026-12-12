# Duckutils CLI

A terminal client for [Duckutils](../README.md). It is the full terminal UI of
[Claurst](https://github.com/kuberwastaken/claurst) (see [NOTICE.md](NOTICE.md)), connected to the Duckutils
backend: you sign in, chat, and the assistant can read, change and run things in a folder of your machine, with your
approval each time.

```
you ──► duckutils (terminal UI) ──HTTPS──► backend ──► agent ──► model
                ▲                                      │
                └──── client tool calls (read, edit, run) ◄┘   each asks you first
```

The backend owns the conversation and the agent loop. This program does not run a second agent: it shows the reply
as it streams, and does what the server asks on this machine only after you allow it.

## Build and run

You need Rust and CMake (the TLS library of Claurst's HTTP client is built from source).

```sh
cd src-rust
cargo build --release -p claurst          # the program is target/release/duckutils
./target/release/duckutils --api-url http://localhost:8080/api --workspace ~/my-project
```

| Option | Meaning |
|---|---|
| `--api-url <URL>` | The backend API. `DUCKUTILS_API_URL` also works. HTTPS is required except for `localhost`. Default `http://localhost:8080/api`. |
| `--workspace <DIR>` | The folder the assistant may read and change. Default: the current folder. |
| `--model <ID>` | A model the backend offers. Default: the first one. |
| `--conversation <ID>` | Continue a conversation and show its earlier text messages. |

It asks for your email and password, then opens the terminal UI. The password is not stored. The tokens stay in
memory, and an expired one is refreshed once; close the program and you sign in again next time.

## What the assistant can do on your machine

The server may ask for four tools. All paths are relative to `--workspace`.

| Tool | Runs as | Asks you? |
|---|---|---|
| `read_file` | Claurst's Read | Not inside the workspace |
| `list_files` | a folder listing | Not inside the workspace |
| `edit_file` (change or create a file) | Claurst's Edit / Write | **Every time** |
| `run_command` | Claurst's Bash | **Every time** |

The server is not trusted, so:

- A path that is absolute, goes up with `..`, leads through a symbolic link, or names a secret (`.env*`, `.git`,
  `.ssh`, `.aws`, `*.pem`, `*.key`, ...) is refused before any tool runs.
- Every edit and every command opens Claurst's approval dialog. Its only answers are **allow once** and **deny**:
  there is no "allow for this session" or "always", and nothing is saved. The permission mode is fixed to the
  default one; the keyboard shortcuts that change it have no effect.
- Your denial goes back to the server, which tells the model not to try again. A call that gets no answer in time is
  stopped.
- A command is **not sandboxed**. Approved commands run with your permissions, in a folder of the workspace.
- What the assistant reads may be sent to the model provider that the backend uses.

## Commands

`/help`, `/exit`, `/theme`, `/vim`, `/copy`, `/export` and the like work as usual. Duckutils adds:
`/new` (or `/clear`) starts a new conversation on the server, `/model [id]` lists or switches the backend's models, and
`/status` shows where you are connected. The commands of the local agent (`/compact`, `/mcp`, `/plugin`, `/skills`,
`/resume`, `/connect`, ...) say that they are not available, because the server runs the agent.

## What is not started in this mode

No local provider or login, hooks, plugins, MCP servers, skill discovery, scheduled tasks, remote control, update
check or model-list download, and no project instruction files. No copy of a conversation is written to disk.
Settings (theme, key bindings, logs) are in `~/.duckutils` (or `$CLAURST_HOME`), apart from an existing Claurst.

## Limits

- Pictures cannot be sent. Documents the assistant makes are only announced (open them in the web app).
- Esc stops the stream here; the server may still finish the reply, and you will see it in the web app.
- Resumed history shows message text, but not previous attachments, artifacts, questions, or reply status.
- While you answer a dialog the stream is not read; the server waits for your answer up to its own time limit.

## Legacy local mode

`duckutils --local ...` is Claurst as it was: the agent runs on your machine with your own provider keys. It is kept
as an explicit opt-in and is not part of the Duckutils product. Its documentation is [README.claurst.md](README.claurst.md).

## Development

```sh
cd src-rust
cargo test -p duckutils-client        # the backend client, against a fake server
cargo test -p claurst duckutils       # the tool bridge, the turn runner and the command policy
cargo test -p claurst-tui             # the terminal UI
```

Layout: `crates/duckutils` is the client of the backend (no terminal code); `crates/cli/src/duckutils/` connects it
to the terminal UI (`turn.rs` plays a reply, `local_tools.rs` runs the server's tool calls, `commands.rs` decides
which slash commands exist).

## Licence

GNU General Public License v3.0, as Claurst: see [LICENSE.md](LICENSE.md) and [NOTICE.md](NOTICE.md).
