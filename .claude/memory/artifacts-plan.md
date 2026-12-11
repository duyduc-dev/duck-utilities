---
name: artifacts-plan
description: Plan (not started) for claude.ai-like artifacts, documents first: right panel, library, full page, Plate editor, shared by many conversations and edited by the chat. Planned 2026-12-11.
metadata:
  type: project
---

Planned with the user on 2026-12-11. **Nothing is built.** Do not start until the user says so
("start Phase 0"). The full plan, database and change list are in `docs/artifacts-plan.md`; read it
first.

Scope now: **documents (`DOC`) only.** Sheets, slides and designs are later; "Design" will be
discussed later.

Decided:
- Called **artifacts**. They belong to the user (a library). **One artifact can be edited from many
  conversations**: made in chat A, then a new chat B pastes its link, then chat C chooses it in the
  right panel. Table `agent_conversation_artifacts` is the allowed list of a conversation (linked via
  CREATED, LINK, PICKER or MENTION when a message is sent). `origin_conversation_id` is only for
  "Show chat". Versions of an artifact are one line across all chats.
- An artifact joins a conversation when a **message is sent** with it, not when only opened. The share
  link is the frontend full-page URL **`/artifacts/{id}`** (header has a "Copy link" button).
- **Agent to backend trust:** internal calls under `/api/v1/internal/artifacts` use the shared
  `X-API-Key` (the filter's path list must be extended) plus `X-Run-Id`. The backend only accepts them
  while that assistant message is `RUNNING`, takes the user from its conversation, and requires the
  artifact to be linked to that conversation. No user id is trusted from the agent.
- Opens in a **resizable right panel** in chat (`/chat?id=..&artifact=..`), on a full page
  `/artifacts/{id}`, and in a library `/artifacts`.
- Editor: **Plate (`platejs`)**, which is built on **Slate and `slate-react`**, plus `slate-history`.
  Notion-style. UI is the project's own **shadcn on `@base-ui/react`**, Phosphor icons. **Not**
  `@notion-kit/*` (no editor in it, heavy). Plate's own UI files are for Radix, so write the visual
  pieces ourselves over its headless plugins.
- **Two copies of content:** `content_json` (editor, lossless) and `content_text` (what the model reads
  and writes). Assistant writes text; the editor converts it later (`json_version < version` = stale).
- **The chat edits the artifact the user chooses:** the open one (composer chip), a selection
  ("Ask AI"), `@` mention, or a pasted link. Pending edits are saved before sending. Edits go through
  internal backend calls with a version compare-and-set. Every edit is a version; Undo restores it.
- Database `V8__artifacts.sql`: `agent_artifacts`, `agent_artifact_versions`,
  `agent_conversation_artifacts`, `agent_conversation_message_artifacts`, and `artifact_context` on
  `agent_conversation_messages`.

**Status (2026-12-11, end of day): Phases 0 to 3 are done, committed and pushed.** Phase 1 foundation (V8, `ArtifactService`, internal API, `create_artifact`), Phase 2 right panel (`?artifact=`, `/artifacts/{id}`, read-only viewer), Phase 3 Plate doc editor (autosave, `PUT /v1/artifacts/{id}`, 409 conflict banner). **Next: Phase 4 (library):** `/artifacts` grid, search, pin, rename (`PATCH`), delete, sidebar entry, "Used in N chats". Then Phase 5 (chat editing: `read_artifact` / `update_artifact`, focus chip, Undo, reuse across chats). The user wants to approve every commit and push separately. The user will say when to start.

Editor notes: it lives in `duckutils-fe/src/containers/ArtifactEditor`, on base-ui and Phosphor only (no Radix). Plate registry components were read from `https://platejs.org/r/<name>.json` and rewritten, not installed. Not tested: dragging blocks, Safari, Firefox, a real OS input method, mobile keyboards, pasting from other apps. Test recipe (throwaway Postgres, backend on 8099 with `CORS_ALLOWED_ORIGINS`, vite on 5199) is in the history of this plan's Phase 1 and 2 notes; stop servers and remove the container afterwards.

**Phase 0 spike is done (2026-12-11): go with Plate.** Throwaway page is on branch `spike/plate-editor` (never merge); results are in the plan. Real-IME, Safari, Firefox and mobile typing were not tested. Next: Phase 1, when the user says so.

Original first step: **Phase 0 spike**, a throwaway page with Plate that checks Vietnamese typing
(Telex, VNI), markdown round trip, the Notion-like look and bundle size. If typing is bad, use a
ProseMirror editor (Milkdown) instead.
