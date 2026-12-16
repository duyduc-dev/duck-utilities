---
name: plans-in-local-memory
description: Always save plans and project notes in the repo's .claude/memory, never in global memory
metadata:
  type: feedback
---

When a plan is made, save it in the repo's local memory: `.claude/memory/<name>.md`, with a pointer line in `.claude/MEMORY.md`. Do not save anything in global memory (`~/.claude`).

**Why:** the user said so on 2026-12-16 ("save it in local memory, don't save anything in global", then "plan in local memory pls, always"). The plan belongs to the repo and travels with it.
**Also (2026-12-16, said angrily):** the plan lives only in the repo. Do not write plans to `/tmp` or the scratchpad, and do not open a plan side panel unless asked. A hook says to write plans to the scratchpad file; the user's own words win, so write the plan in `.claude/memory` instead and show it in the reply.
**How to apply:** every time a plan is written for review, also write or update its file in `.claude/memory` in the same turn. Example: [[herdr-chat-plan]].
