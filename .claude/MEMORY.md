# DuckUtils Project Memory Index

- [Project Overview](memory/project-overview.md) — Monorepo structure, three services (FE/BE/Agent), infrastructure, key files, and dev commands
- [PDF translation to-do](memory/pdf-translation-todo.md) — open work to start later: backend storage upload, file ownership, flow review items
- [Artifacts plan](memory/artifacts-plan.md) — claude.ai-like artifacts (documents first): Phases 0 to 3 pushed, Phases 4 (library), 5a, 5b, 5c-part and most of 6 (callout, toggle, colours, images, merge) built but not committed; Retry baseline, columns, page break, bookmark not built; full plan in docs/artifacts-plan.md
- [Herdr chat plan](memory/herdr-chat-plan.md) — Duck chat answered by Claude in Docker on a server through Herdr, behind a backend DB feature flag; FCC stays fallback
- [Plans in local memory](memory/plans-in-local-memory.md) — always save plans in the repo's .claude/memory, never in global memory
- [Feature flag plan](memory/feature-flag-plan.md) — DB feature flags in the backend (first: herdr_chat), read by FE and the Python agent; backend first
- [Frontend: enum, not derived type](memory/frontend-enum-not-derived-type.md) — never build a type from a variable in TypeScript; use an enum