# Notice

The Duckutils CLI is based on **Claurst**, an open-source terminal coding agent.

- Original work: Claurst, <https://github.com/kuberwastaken/claurst>, copyright the Claurst contributors.
- Licence: GNU General Public License, version 3 (see [LICENSE.md](LICENSE.md)). The Duckutils CLI is distributed
  under the same licence, and so is every change made to it.

## What Duckutils changed

- The executable is `duckutils`. By default it talks to the Duckutils backend, which runs the agent; the local agent
  loop, providers, plugins, hooks, MCP servers, cron scheduler and remote control of Claurst are not started.
- `src-rust/crates/duckutils` (`duckutils-client`): a client for the Duckutils backend (sign-in, conversations,
  server-sent events, client tools).
- `src-rust/crates/cli/src/duckutils/`: runs a reply of the backend in Claurst's terminal UI and runs the tools the
  server asks for through Claurst's own tools and permission dialogs.
- The name, the welcome box, the mascot (the Duckutils duck) and the accent colour of the terminal UI.
- Claurst's original behaviour remains available as `duckutils --local`; see [README.claurst.md](README.claurst.md),
  which is Claurst's own README.

The files `install.sh`, `install.ps1`, `npm/`, `index.html`, `CNAME` and `public/` are inherited from Claurst. They
install or present Claurst, not Duckutils.
