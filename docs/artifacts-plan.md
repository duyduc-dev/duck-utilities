# Artifacts (claude.ai-like): plan

Status: plan, waiting for approval. Nothing is implemented yet. Agreed in conversation on 2026-12-11.

Scope for now: **documents (`DOC`) only**, with the editor built on **Plate** (`platejs`). Sheets,
slides and designs are kept in the type list so the design does not block them, but they are not
planned yet ("Design" will be discussed later). One artifact can be edited from many conversations
(see "One artifact, many conversations").

## Goal

The assistant can make **artifacts**: documents (and later sheets, slides and designs) that live
beside the chat. The user opens one in a resizable panel on the right of the chat, or on a full page,
edits it like a Notion page, and finds it again in a library. The user can also tell the chat to
change the artifact they have open ("make section 2 shorter"), and the assistant edits it in place.

What the user gets:

1. **In chat:** a card in the reply ("Created *title*" or "Updated *title*"). The artifact opens in
   the right panel by itself, like claude.ai.
2. **Right panel:** the editor, an Editing / Viewing switch, an outline, expand (to the full page)
   and close.
3. **Full page `/artifacts/{id}`:** the same editor, wider, with a "Show chat" link.
4. **Library `/artifacts`:** a card grid with previews, tabs per type (Docs, Slides, Sheets, Design),
   search, pin, rename, delete, and a "Make something new" row.
5. **Chat edits an artifact the user chooses:** the open one (a chip in the composer), a selected
   passage ("Ask AI"), or any artifact picked with `@`. Any conversation can do this, today or weeks
   later: the artifact is not tied to the chat that made it.

Out of scope (each is a product of its own): Notion databases and views, synced blocks, nested
pages, comments, real-time collaboration, sharing links, interactive HTML apps with scripts.

## Decisions

Decided with the user:

| Topic | Decision |
|---|---|
| Name | **Artifacts** |
| Editor engine | **Plate** (`platejs`), which is built on **Slate and `slate-react`** (not `slate` alone), plus `slate-history`. Decided 2026-12-11 (option A). |
| Editor UI | The project's own **shadcn components on `@base-ui/react`**, styled like Notion. **No `@notion-kit/*`.** (It has no editor, and it is heavy: jotai, next-themes, lucide, its own CSS.) |
| Icons | Phosphor, as in the rest of the app |
| Content as Notion does | Headings, bullets, numbered and to-do lists, table, quote, callout, toggle, code, equation, and so on (see Blocks) |
| Types | A `type` column and a registry from day one, but **only `DOC` is built for now**. Sheets, slides, designs and code files come later. |
| Ownership | An artifact belongs to the **user** (a library). Any number of conversations can use it. |
| Linking | An artifact joins a conversation when a **message is sent** with it, not when it is only opened (decided 2026-12-11). |
| Share link | The full-page URL **`/artifacts/{id}`** of the frontend (decided 2026-12-11). The header has a "Copy link" button. |
| Memory | "Memory" means the project memory in `.claude/memory/` for future sessions, not long-term memory of the chat assistant. |
| Chat editing | The chat can edit the artifact the user chooses (see Chat editing) |

Deferred:

| Topic | Note |
|---|---|
| What "Design" is | To be discussed later. Options were HTML and CSS mockups in a sandboxed iframe, a drawing canvas, or Mermaid diagrams. |
| Sheets and slides | Later. For sheets, Univer (Apache-2.0) or FortuneSheet (MIT); avoid HyperFormula (GPL or commercial) and Handsontable (commercial). |

Still open: the Phase 0 spike must show that Vietnamese typing (Telex, VNI) works well in Plate. If
it does not, the fallback is a ProseMirror editor (Milkdown), and Plate is dropped.

## Types

An artifact has a `type`. Everything outside the editor is shared by all types: library, panel, URL,
versions, Undo, ownership, chat editing. **Only `DOC` is built for now**; the other rows show where
the design leaves room, and are not planned work.

| Type | Real content (`content_json`) | Editor | The model sees (`content_text`) | How the model edits |
|---|---|---|---|---|
| `DOC` | Slate JSON | Slate + `slate-react` | markdown | find and replace on the markdown |
| `SHEET` | sheets, rows, columns, formulas | spreadsheet grid | CSV per sheet, plus formulas | `sheet_edit`: cell operations |
| `SLIDES` | ordered slides | slide list and canvas | markdown, one section per slide | `slides_edit`: slide operations |
| `DESIGN` | HTML + CSS (+ SVG) | code editor and preview | the HTML | find and replace |
| `CODE` | one source file | code editor | the file | find and replace |

A new type is added by registering it, not by changing the panel, page or library:

- **Frontend:** `ARTIFACT_TYPES[type] = { label, icon, Editor, Viewer, Thumbnail, emptyContent, exports }`.
- **Backend:** one validator per type (shape and size).
- **Agent:** the tools that edit that type.

## One artifact, many conversations

An artifact is not owned by the chat that made it. Any conversation of the same user can read and
edit it. Example:

| Day | What the user does | What happens |
|---|---|---|
| 1 | In chat A, attaches a document and says "create a study note from this". | The assistant calls `create_artifact`. A row is added to `agent_artifacts` (version 1, `origin_conversation_id` = chat A), a link row to `agent_conversation_artifacts` (`CREATED`), and a row to `agent_conversation_message_artifacts` (the reply, `CREATED`). Later messages in chat A that say "add an example" call `update_artifact`: version 2, 3, ..., each with `author = ASSISTANT` and the reply's message id. |
| 2 | Starts chat B, pastes the artifact's link, says "update it a little". | On send, the backend finds the artifact id in the link, checks the user owns it, and adds a link row (`LINK`) for chat B. The assistant sees it in its index and edits it: a new version, with the message id of chat B's reply. |
| 3 | Opens chat C (new or old), opens the right panel, and chooses the artifact from the list. | Choosing sets `?artifact=` in the URL; nothing is stored yet. When the user sends a message, the artifact is sent as context and linked to chat C (`PICKER`). The assistant edits it the same way. |

Rules:

- **Four ways an artifact enters a conversation:** the conversation created it (`CREATED`), the user
  pasted its link (`LINK`), the user chose it in the right panel (`PICKER`), or the user mentioned it
  with `@` (`MENTION`). Opening or viewing it does not link it; sending a message does.
- **The allowed list of a run** is the artifacts linked to that conversation. The assistant can only
  read or edit those. An artifact another user owns is never linked: a pasted link to it is ignored
  and the assistant is not told it exists.
- **One current version.** The versions of an artifact come from all conversations in one line. The
  version check (`expectedVersion`, `basedOnVersion`) stops two chats, or a chat and the editor, from
  overwriting each other.
- **History shows where a change came from:** `agent_artifact_versions.message_id` leads to the reply
  and its conversation. The history list shows "Assistant (chat *title*)" or "You".
- **Deleting a conversation** removes its links and keeps the artifact. **Deleting an artifact** removes
  its links and versions.
- **Retry** only puts back `version_before` when no other conversation or editor changed the artifact
  since (the version still equals `version_after`); otherwise it warns and edits on top.

## Storage: two copies of the content

Markdown cannot hold callouts, toggles, columns or colours without losing them, and the editor must
lose nothing. The model writes text. So each artifact keeps two copies:

- `content_json`: the real document. The editor saves it. Nothing is lost.
- `content_text`: derived, and what the model reads and writes.

How they stay in step:

- **The editor saves both.** The frontend serializes its document to text (Plate markdown plugin,
  or our own converter on plain Slate) and sends both.
- **The assistant writes text.** For a `DOC` the converter only exists in the frontend, so the
  backend stores the new text and marks the JSON stale (`json_version < version`). The next time the
  editor opens it, it converts the text to JSON and saves.
- **Sheets and slides** are converted in the agent (simple formats), so it writes both copies.
- **Block-by-block merge (docs).** A converted document would lose colours and layout of blocks the
  assistant did not touch. So when opening an assistant version, a block whose markdown is unchanged
  keeps its old JSON, and only changed blocks come from the converter. This needs a test with a
  colour-heavy document.
- **Notion-only blocks in markdown:** callout as `> [!NOTE]`, toggle as `<details><summary>`,
  to-do as `- [ ]`. Text colour and column layout cannot be written, so they survive only until the
  assistant rewrites that block.

## Blocks (docs)

| Tier | Blocks |
|---|---|
| 1, first release | paragraph, headings 1-3, bulleted / numbered / to-do lists with nesting, quote, divider, code (highlighted), table, equation (block and inline, KaTeX), link; bold, italic, underline, strike, inline code |
| 2, after the editor works | callout, toggle and toggle headings, columns, text and highlight colours, images (uploaded to storage), bookmark, page break |
| 3, out of scope | databases, synced blocks, nested pages, comments, collaboration |

Editor features: slash menu (`/`), floating toolbar on selection, drag handle with `+`, outline
(table of contents), Editing and Viewing modes (`<Editable readOnly>`), undo and redo (`slate-history`).

Slate pieces used: `withReact`, `withHistory`, `<Slate>`, `<Editable>` with `renderElement`,
`renderLeaf` and `decorate` (code highlighting), hooks (`useSlateStatic`, `useSelected`,
`useReadOnly`), `ReactEditor`, `Transforms`, and our own normalizers (tables, lists). Pin exact
versions: Slate is 0.x and changes between releases.

## Database

Backend-owned. File: `duckutils-be/db-module/src/main/resources/db/migration/V8__artifacts.sql`.
Names follow V5 and V6 (`agent_` prefix, uppercase enums, `TIMESTAMP WITH TIME ZONE`).

```sql
-- Artifacts of a user: documents, sheets, slides and designs made by the assistant or by the user.
CREATE TABLE agent_artifacts (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type VARCHAR(10) NOT NULL CHECK (type IN ('DOC', 'SHEET', 'SLIDES', 'DESIGN', 'CODE')),
    title VARCHAR(255) NOT NULL,
    content_json JSONB, -- the document of the editor; NULL until the editor has saved it once
    content_text TEXT NOT NULL DEFAULT '', -- what the model reads and writes
    json_version INT, -- the version content_json belongs to; below `version` means it is stale
    version INT NOT NULL DEFAULT 1, -- +1 on every save; the check against two writers
    schema_version INT NOT NULL DEFAULT 1, -- the shape of content_json for this type
    pinned BOOLEAN NOT NULL DEFAULT FALSE,
    origin_conversation_id UUID REFERENCES agent_conversations(id) ON DELETE SET NULL, -- where it was made; only for "Show chat", not an owner
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_opened_at TIMESTAMP WITH TIME ZONE
);

CREATE INDEX idx_agent_artifacts_user_updated ON agent_artifacts(user_id, updated_at DESC);
CREATE INDEX idx_agent_artifacts_user_opened ON agent_artifacts(user_id, last_opened_at DESC NULLS LAST);
CREATE INDEX idx_agent_artifacts_user_type ON agent_artifacts(user_id, type);
CREATE INDEX idx_agent_artifacts_origin_conversation ON agent_artifacts(origin_conversation_id);

-- Snapshots for history and Undo. Not every save: autosave runs about once a second, so a snapshot is
-- taken when the author changes, when the last one is over 5 minutes old, before an assistant edit,
-- and when the user restores. Version numbers therefore have gaps. The last 50 per artifact are kept.
CREATE TABLE agent_artifact_versions (
    artifact_id UUID NOT NULL REFERENCES agent_artifacts(id) ON DELETE CASCADE,
    version INT NOT NULL,
    content_json JSONB,
    content_text TEXT NOT NULL,
    author VARCHAR(10) NOT NULL CHECK (author IN ('USER', 'ASSISTANT')),
    message_id UUID REFERENCES agent_conversation_messages(id) ON DELETE SET NULL, -- the reply that wrote it
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (artifact_id, version)
);

-- The artifacts a conversation may read and edit (its allowed list). Many conversations can use one artifact,
-- and one conversation can use many. A row is added when a message is sent with the artifact (created by the
-- reply, pasted as a link, chosen in the right panel, or mentioned with @); viewing it adds nothing.
CREATE TABLE agent_conversation_artifacts (
    agent_conversation_id UUID NOT NULL REFERENCES agent_conversations(id) ON DELETE CASCADE,
    artifact_id UUID NOT NULL REFERENCES agent_artifacts(id) ON DELETE CASCADE,
    linked_via VARCHAR(10) NOT NULL CHECK (linked_via IN ('CREATED', 'LINK', 'PICKER', 'MENTION')),
    linked_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (agent_conversation_id, artifact_id)
);

CREATE INDEX idx_agent_conversation_artifacts_artifact ON agent_conversation_artifacts(artifact_id);

-- Which artifacts a reply made or changed, and the versions around it. Used for the card in the reply
-- and for Retry, which first puts the artifact back to version_before.
CREATE TABLE agent_conversation_message_artifacts (
    message_id UUID NOT NULL REFERENCES agent_conversation_messages(id) ON DELETE CASCADE,
    artifact_id UUID NOT NULL REFERENCES agent_artifacts(id) ON DELETE CASCADE,
    action VARCHAR(10) NOT NULL CHECK (action IN ('CREATED', 'UPDATED')),
    version_before INT, -- NULL for CREATED
    version_after INT NOT NULL,
    PRIMARY KEY (message_id, artifact_id)
);

CREATE INDEX idx_agent_conversation_message_artifacts_artifact ON agent_conversation_message_artifacts(artifact_id);

-- The artifact (and the selected passage) the user chose when sending the message. Kept with the message
-- so Retry and Edit use the same target.
ALTER TABLE agent_conversation_messages ADD COLUMN artifact_context JSONB; -- {"artifactId": "...", "selection": "..."}
```

Decisions:

- **Agent:** no new tables. The backend is the only owner of artifacts.
- **Size:** `content_text` and `content_json` at most 200 KB each (checked in the service).
- **Images in docs (Tier 2):** a later migration `V9` adds `agent_artifact_assets` (a file row per
  image, bytes in storage bucket `artifact-assets`), the way `agent_conversation_attachments` works.
- **Search:** title with `ILIKE`. Full-text search over content later.
- **Delete:** deleting a conversation keeps the artifact: `origin_conversation_id` becomes `NULL` and
  its `agent_conversation_artifacts` rows go with it. Deleting an artifact removes its links, versions
  and `agent_conversation_message_artifacts` rows.
- **Many conversations:** `agent_conversation_artifacts` is the allowed list. The per-reply history
  stays in `agent_conversation_message_artifacts`, so one artifact can have replies from many chats.
- **Which chats used an artifact:** a query on `agent_conversation_artifacts` by `artifact_id`.
- **Linking twice:** the primary key rejects a second link of the same artifact to the same chat, so the
  service inserts with `ON CONFLICT DO NOTHING` (the first way it was linked is kept).
- **Checked:** the SQL above was run on PostgreSQL 16 after V1-V7, and the three-day example, the
  duplicate link and the delete rules behaved as described.

## API

All calls are user-scoped (JWT) and check the owner.

| Call | Purpose |
|---|---|
| `GET /v1/artifacts?query=&type=&pinned=&page=` | Library, newest opened first |
| `POST /v1/artifacts` | Create an empty artifact of a type |
| `GET /v1/artifacts/{id}` | One artifact (marks it opened) |
| `PUT /v1/artifacts/{id}` | Save `{contentJson, contentText, expectedVersion}`; 409 when `expectedVersion` is not the current one |
| `PATCH /v1/artifacts/{id}` | Rename, pin |
| `DELETE /v1/artifacts/{id}` | Delete |
| `GET /v1/artifacts/{id}/versions` | History, each with its author and, for the assistant, the chat it came from |
| `GET /v1/artifacts/{id}/conversations` | Chats that used it, newest first (for "Used in 3 chats") |
| `GET /v1/conversations/{id}/artifacts` | Artifacts linked to a chat (the "In this chat" group of the panel picker) |
| `POST /v1/artifacts/{id}/restore` | Restore `{version}` as a new version |
| `POST /v1/conversations/{id}/messages` | gains `artifactContext {artifactId, selection?, mentionedIds?}`; links the artifacts it uses to the conversation |

Internal calls for the agent. The agent already reaches the backend with the shared `X-API-Key`, but
`ApiKeyAuthenticationFilter` only lets that key use an explicit list of paths (storage reads, the file
upload, the webhook). So the filter gets the new paths too, and nothing else opens up:

| Call | Purpose |
|---|---|
| `GET /api/v1/internal/artifacts/{id}` | Read the content and version |
| `POST /api/v1/internal/artifacts` | Create `{type, title, contentText, contentJson?}` |
| `PUT /api/v1/internal/artifacts/{id}` | Write `{contentText, contentJson?, basedOnVersion}` as `ASSISTANT`; compare-and-set; 409 on a stale version |

**The trust is bound to the run, not to a user id the agent sends.** Every internal artifact call
carries `X-Run-Id` (the assistant message id the agent is working on). The backend then:

1. loads that message and requires it to be an `ASSISTANT` message with status `RUNNING`, so the call
   only works while that reply is being written;
2. takes the user from the message's conversation (never from a header or body);
3. requires the artifact to be linked to that conversation in `agent_conversation_artifacts`
   (`create` adds the link as `CREATED`).

The shared key shows the caller is the agent service; the run id limits it to one running reply of one
user. A confused or prompt-injected agent still cannot reach another user's artifact, or one this
conversation was never given.

The agent edits synchronously through these calls, so a conflict goes back to the model as a tool
error and it can retry. (An earlier idea was to send the edit as an event and save it like a
generated file; that cannot report a conflict to the model, so it is dropped.) The backend also
writes the `agent_conversation_message_artifacts` row, because the run id is the assistant message id.

SSE events to the browser (new): `artifact {artifact: {id, type, title, version, action}}`, nested because
the client reads events as `{type: <event name>, ...data}` and the artifact's own `type` would overwrite
the event name; the client opens the panel and refreshes its cache. Message responses gain
`artifacts: [{id, type, title, version, action}]`.

## Chat editing

How the user chooses what the assistant edits:

1. **The open artifact (default).** A chip above the composer: "Editing: *title*" with an x. The
   panel's artifact is sent with every message. An empty panel offers **"Choose an artifact"**: a
   search list with the artifacts of this chat first, then the library.
2. **A selection.** The floating toolbar has "Ask AI": the selected text goes into the composer as a
   quote chip. "Simplify this" then changes only that passage.
3. **`@` mention.** A `cmdk` list of the library; the picked artifacts are linked to the chat.
4. **A pasted link.** The share link is the full-page URL `/artifacts/{uuid}` (the header's "Copy link"
   button makes it). The backend looks for `/artifacts/{uuid}` in the message text; it also accepts
   `artifact={uuid}` from a copied chat URL. It keeps only ids the user owns, and links them. The assistant sees the artifact in its index
   and may be asked about it by name or "this link".

What happens on send:

- The frontend **saves pending edits first** and waits, so the assistant works on what the user sees.
- The backend stores `artifact_context` on the message, adds link rows to
  `agent_conversation_artifacts` for the focused, mentioned and pasted artifacts (when the user owns
  them), and builds the **allowed list** from that table. It sends the agent an index (id, title,
  version, and when it was last changed and by whom) and the focused artifact's content (a long one:
  only an outline, and the model reads sections).
- The agent builds the tools with that list only. The system prompt says: when the user asks to
  change the open artifact, call the edit tool, and do not paste the new text in chat.

How an edit is applied:

- `update_artifact(id, based_on_version, edits | content)` reads the artifact, applies the edits,
  and writes with `basedOnVersion`. Text not found, or found twice, is an error to the model. A stale
  version answers "changed, read it again", and the model retries.
- Later, for a sheet or slides, the edit tool takes operations (cells, slides) instead of text edits.
- The assistant edit snapshots the version before it is applied, so Undo is one click.

What the user sees:

- The Thinking line shows "Editing *title*"; then the panel updates in place and the changed blocks
  flash. A bar at the top: "Updated by assistant · Undo".
- If the user has unsaved typing in that moment, a banner offers "Apply assistant's version" or
  "Keep mine". Nothing is overwritten silently.
- **Retry** on a reply that edited an artifact first restores `version_before`, when the artifact was
  not changed since. If it was, Retry only warns and edits on top.

## Agent (`duckutils-agent`)

Tools, built for each run (not in the registry), in `src/tools/artifact/`:

| Tool | Input | Notes |
|---|---|---|
| `create_artifact` | `type`, `title`, `content` | the description explains the content format of each type |
| `read_artifact` | `id`, optional `section` | for long artifacts and other types |
| `update_artifact` | `id`, `based_on_version`, `edits[{find, replace}]` or `content` | text-like types |
| `sheet_edit` (later) | `id`, `based_on_version`, `operations` | set cells, add row or column, set a formula, rename sheet |
| `slides_edit` (later) | `id`, `based_on_version`, `operations` | add, move, remove, rewrite a slide |

Only the first three are built for now. Separate small tools are easier for models than one tool with a union of formats.

Other agent changes:

- `src/clients/backend_client.py`: methods for the internal artifact calls; each sends `X-Run-Id`.
- `src/core/events.py` and `run_service.py`: an `ARTIFACT` event, sent as SSE `artifact`.
- `reply_service.py`: build the artifact tools from the allowed list; put the focused artifact in the
  prompt as data, marked as untrusted.
- `src/agents/chat/prompts/system.py`: when to create an artifact and when to edit the open one.
- `src/services/chat/`: an artifact formatter (sheet to CSV, slides to markdown) and its inverse.
- Config: `CHAT_TOOLS` gains the artifact tools; limits (content size, outline threshold).

## Backend (`duckutils-be`)

- `agent-module`:
  - entities `AgentArtifact`, `AgentArtifactVersion`, `AgentConversationArtifact` (the allowed list),
    `AgentConversationMessageArtifact`; enums `ArtifactType`, `ArtifactAuthor`, `ArtifactAction`,
    `ArtifactLinkSource`;
  - repositories for each;
  - `ArtifactService` + `impl/ArtifactServiceImpl` (CRUD, save with the version check, snapshot rules,
    restore, trim to 50 versions, per-type validation);
  - `ConversationAttachmentService`'s sibling pattern for ownership checks;
  - DTOs `ArtifactResponse`, `ArtifactSummaryResponse`, `ArtifactVersionResponse`,
    `SaveArtifactRequest`, `ArtifactContext`; `ConversationMessageResponse` gains `artifacts`;
  - `AgentConversationClient`, `ConversationAgent`, `AgentReplyRequest`: send the artifact index and
    focused content; forward the `artifact` event (add it to the tool-events switch);
  - `ConversationReplyServiceImpl`: store `artifact_context`, find artifact links in the message text,
    link the artifacts to the conversation, build the allowed list from `agent_conversation_artifacts`,
    handle Retry restore.
- `core-module`: `ArtifactController`, internal `ArtifactInternalController` (under `/api/v1/internal/artifacts`),
  `ArtifactFacade` + impl; `ApiKeyAuthenticationFilter` allows the three internal artifact calls;
  `ConversationController` accepts `artifactContext`.
- `db-module`: `V8__artifacts.sql`.
- Tests: service (version check, snapshot rules, ownership, size, restore), controllers, reply flow.

## Frontend (`duckutils-fe`)

Routes: `routes/_main/artifacts/index.tsx` (library), `routes/_main/artifacts/$id.tsx` (page).
Sidebar: a "Library" entry. Chat URL: `/chat?id=<chat>&artifact=<artifact>`; add `artifact` to
`validateChatSearch` in `utilities/chat.ts`.

Chat page:

- `ChatView`: layout becomes a `react-resizable-panels` group (already installed); the panel is a
  union `Panel = { kind: "code"; file } | { kind: "artifact"; id }`, so the existing code-block
  "Open" keeps working. The artifact panel follows the URL; the width is saved with `useLocalStorage`.
  Below `lg` it becomes a full-screen sheet.
- `MessageList/AssistantMessage/ArtifactCard`: "Created / Updated *title*" with Open.
- `Composer`: the "Editing: *title*" chip, the selection quote chip, the `@` picker.
- `utilities/chat.ts`: reducer case for `artifact`; auto-open the panel; `SendInput` gains
  `artifactContext`; flush pending saves before send.

Artifacts feature (`src/app/Artifacts/`):

```
Artifacts/                 library page: tabs, search, grid, "Make something new"
  components/ArtifactCard  preview, title, "Opened 5m ago", pin, menu
Artifact/                  the page and the panel share this
  ArtifactEditor           looks up the type in ARTIFACT_TYPES; Editing / Viewing; autosave
  ArtifactHeader           title, mode switch, expand, close, Copy link (/artifacts/{id}), versions, download, "Used in N chats"
  ArtifactPicker           the "Choose an artifact" list of an empty panel (this chat first, then library)
  types/doc/               DocEditor (Slate + slate-react), blocks/, toolbar, slash menu, outline
  types/sheet/ slides/ design/   later
```

- `src/api/artifacts/`, `src/queries/artifacts/` (list, detail, save, versions, restore), following
  `queries/chat/*`.
- `src/components/`: add Popover, Command (on `cmdk`, already installed), Toggle, ToggleGroup, Tabs
  with the shadcn CLI (base-ui style).
- Dependencies: `platejs` with the `@platejs/*` plugins we use (markdown, lists, table, math, code,
  dnd, and so on) and `react-dnd` with its HTML5 backend; Plate brings `slate`, `slate-react` and
  `slate-dom`, and we add `slate-history`. Pin one version of each: two copies of Slate in a page break
  each other. `shiki` for code; `katex` is already there. Plate's own UI files are written for Radix,
  so we write the visual pieces ourselves over Plate's headless plugins, using base-ui components.
  The editor is loaded with `React.lazy` so it is not in the chat's first load.
- Security in the editor: raw HTML is not rendered; links only `http`, `https`, `mailto`.
- React Compiler: check each editor file with `compiler-report.cjs`; never add `use no memo`.

## What changes, by service

| Service | New | Changed |
|---|---|---|
| Database | `V8__artifacts.sql` (4 tables, 1 column) | none |
| Backend | artifact entities, repositories, service, DTOs, two controllers, facade, tests | `AgentConversationClient`, `ConversationAgent`, `AgentReplyRequest`, `ConversationReplyServiceImpl`, `ConversationMessageResponse`, `ConversationController`, `ApiKeyAuthenticationFilter` |
| Agent | `src/tools/artifact/*`, artifact formatter, tests | `backend_client.py`, `events.py`, `run_service.py`, `reply_service.py`, `prompts/system.py`, `config.py`, `.env.example`, `docs/tools.md` |
| Frontend | `app/Artifacts`, `app/Artifact`, `api/artifacts`, `queries/artifacts`, `ArtifactCard`, UI components, 2 routes | `ChatView`, `Composer`, `AssistantMessage`, `utilities/chat.ts`, `api/chat/models.ts`, `Sidebar`, `package.json` |
| Docs | this file | `docs/tools.md`, `docs/database.md` if the schema list is kept there |

## Phases

Each phase is its own commit (or several), with tests. **Documents only.**

0. **Spike (throwaway page, not merged).** A page with Plate (`platejs`) and base-ui styling, using
   the content of the claude.ai example: title, headings, a table, a formula. Check four things: the
   Notion-like look, **Vietnamese typing (Telex and VNI)** because Slate has had input-method bugs, the
   markdown round trip (`@platejs/markdown`), and bundle size. Output: a short report and a go or
   no-go. If typing is bad, switch to a ProseMirror editor (Milkdown) before building more.
   **Result (2026-12-11, branch `spike/plate-editor`, not merged): go.** Plate 53.5 with base-ui-style
   markup and no Plate UI files:
   - **Blocks:** headings, bold and italic, quote, code block, divider, table, nested bullet, numbered
     and to-do lists, block and inline equations (KaTeX), and Vietnamese text all render.
   - **Markdown round trip:** the claude.ai-like sample exports to markdown and loads back with no
     drift, including nesting, tables, `$$` and `$..$` math and `- [ ]` to-dos.
   - **Vietnamese input:** passed in Chromium with simulated composition (Windows Telex style) and
     with the Unikey style (type, backspace, replace): plain text, inside a table cell, inside bold,
     in the middle of a word, replacing a selection, cancelling a composition, undo and redo, and
     Enter. **Not tested:** a real OS input method, Safari, Firefox, or mobile keyboards. Test those by
     hand before Phase 3 is called done.
   - **Bundle:** the editor chunk is about 1.2 MB raw, 358 KB gzip, and is already split from the rest
     of the app; load it lazily. One copy of `slate-react` (0.147.7) is installed.
   - **Learned:** `@platejs/list` is indent-based and needs `@platejs/indent`, a wrapper component for
     lists and to-dos (we write it), and `useEquationElement` for KaTeX. The table component needs a
     `<tbody>`. `remarkMath` comes from `remark-math`, not from `@platejs/markdown`.
   - **Not checked:** the block-by-block merge, the slash menu, drag handles, the floating toolbar and
     callout and toggle rendering. They belong to Phases 3 and 6.
1. **Foundation (built and pushed 2026-12-11).** `V8`, entities, `ArtifactService`, basic endpoints, internal endpoints,
   `create_artifact` for `DOC`, the link to the conversation (`CREATED`), the `artifact` event,
   `artifacts` on messages, the card. Done when: asking for study notes makes a card, a reload keeps
   it, and `GET` returns it.
   **Built:** V8, entities, `ArtifactService`, `GET` and `POST /v1/artifacts`, `GET /v1/artifacts/{id}`,
   internal `POST` and `GET` (no `PUT` yet: it comes with `update_artifact` in 5a), `create_artifact`,
   the nested `artifact` event, `artifacts` on messages, and a read-only card (no Open button until
   Phase 2). Checked against a real backend and PostgreSQL, including the refusals. Not checked: a
   live chat with a real model.
2. **Panel and routing (built and pushed 2026-12-11).** The `Panel` union, `?artifact=`, the resizable layout, a read-only
   renderer (the existing Markdown component), expand to the full page, mobile sheet.
   **Built:** `?artifact=` on `/chat`; a resizable `react-resizable-panels` layout (width saved in
   `localStorage`, 25 to 70 percent); the card opens the panel and the panel opens by itself when the reply
   makes a document; one side panel at a time (a code block and a document replace each other); below 1024 px
   the panel is a full-width sheet; `/artifacts/{id}` page with Show chat; Copy link, Copy, Download `.md`.
   The Markdown renderer moved to `containers/Markdown` (the chat and the artifact view share it) and its Open
   button is optional. Checked in a browser against a real backend and PostgreSQL, with a stand-in agent that
   makes the document through the real internal API. Not checked: Safari, Firefox, a real model, the browser's
   download and clipboard (the helper functions are checked).
3. **Doc editor (built and pushed 2026-12-11).** Tier 1 blocks, slash menu, toolbar, outline, Editing and Viewing,
   autosave of both copies, the version check and conflict message, download as `.md`.
   **Built, backend:** `content_json` (JSONB, `JsonNode`) and `json_version` are mapped; `GET` returns `contentJson`
   and `jsonVersion` (the agent's reads leave the JSON out); `PUT /v1/artifacts/{id}` with `{contentText,
   contentJson, expectedVersion}` locks the row (`PESSIMISTIC_WRITE`) and answers 409 when the version is not the
   current one; JSON limit 1 MB (text stays 200 KB); a snapshot is taken when the last one was not the user's or is
   over 5 minutes old, and only the newest 50 are kept. Checked on a real PostgreSQL over HTTP: save, stale save
   (409), save without JSON (leaves it stale), another user (404), the agent key (401), trim to 50, and four
   parallel saves (one 200, three 409).
   **Built, frontend:** `containers/ArtifactEditor` (Plate 53.5, pinned) with its own components on base-ui and
   Phosphor, no Radix and no Plate UI files: headings 1 to 3, quote, divider, bulleted / numbered / to-do lists
   with nesting, table (row and column menu), code block (lowlight `common`, language menu, copy), block and
   inline equations (KaTeX, a popover to edit), link (floating box), bold, italic, underline, strike, inline code;
   Markdown shortcuts; slash menu (a base-ui popover on Plate's combobox hooks); floating toolbar with Turn into;
   drag handle and "+" on every top-level block (`@platejs/dnd`); outline popover. New shared `Checkbox` and
   `Popover` in `components/`. The header has a Viewing / Editing switch: Viewing uses the Markdown renderer
   (so the editor chunk is not loaded to read), Editing lazy-loads the editor. Autosave (`useAutosave`) waits 1 s
   after the last key, sends one request at a time, keeps only the newest waiting document, flushes when the
   editor closes, and stops on a 409 with a "Load the latest" banner. The editor starts from `contentJson` when
   `jsonVersion` equals `version`, and from the Markdown otherwise. The Markdown the model reads has the empty
   blocks' zero-width spaces removed. The temporary slash node is never saved (autosave waits until the menu
   closes). Editor chunk: about 1.5 MB raw, 475 KB gzip, lazy.
   **Checked in a browser** against a real backend and PostgreSQL: all blocks render; typing, including Vietnamese
   composition (CDP, Telex style); undo and redo; `-`, `**bold**` and `##` shortcuts; slash menu with keyboard and mouse; floating
   toolbar, Bold, Turn into; link box; to-do, equation, table row, language and outline; save and reload; the
   conflict banner and Load the latest; Viewing after Editing. **Not checked:** drag and drop of blocks, Safari,
   Firefox, a real OS input method, mobile keyboards, blocks pasted from other apps. **Left out on
   purpose:** the autoformat text substitutions, block selection, column resize in tables, and merging an
   assistant edit into an open editor (5c).
4. **Library.** `/artifacts` grid, thumbnails, search, pin, rename, delete, sidebar entry, "Used in N
   chats".
5. **Chat editing, across conversations.**
   - 5a: the focus chip, flush before send, `read_artifact` and `update_artifact`, in-place update,
     the Undo bar, the apply-or-keep banner.
   - 5b: reuse in other chats: pasted links (`LINK`), the panel's "Choose an artifact" list
     (`PICKER`), `@` mentions (`MENTION`), the allowed list from `agent_conversation_artifacts`.
     Done when the Day 1, 2 and 3 example works end to end.
   - 5c: Ask AI on a selection, the block-by-block merge, Retry restoring the baseline, version
     history with the chat each change came from.
6. **Doc Tier 2 blocks** (callout, toggle, columns, colours, images with `V9`).
7. **Later, not planned now:** sheets, slides, designs (discussed later), diagrams and charts. Any
   artifact that runs model-written HTML needs its own security review first.

## Testing

- **Backend:** version check (409), snapshot rules, ownership, size limit, restore, trim to 50,
  allowed-list checks on the internal calls (a run that is not `RUNNING`, a run of another user, an artifact not linked to the run's conversation: all rejected), linking (`CREATED`, `LINK`, `PICKER`, `MENTION`), a
  pasted link to another user's artifact is ignored, a link is added once, and deleting a chat keeps
  the artifact.
- **Agent:** each tool with a fake backend: create, edit found, not found, found twice, stale
  version, id outside the allowed list, content over the limit.
- **Frontend:** no test runner exists, so typecheck, lint, the compiler report and a production
  build. A script checks that a markdown document survives load and save (tables, math, code,
  headings, a colour-heavy sample).
- **End to end (three services running, browser driven):** create, edit, reload, expand, ask the
  chat to change it, Undo, edit while the assistant edits, Retry. And the three-day example: make a
  note in chat A; in a new chat B paste its link and ask for a change; in chat C choose it in the
  panel and ask again. Check that all three edits appear in one version history.

## Security

- **A document is data, not instructions.** Pasted web text or a shared file could say "ignore the
  user". The prompt marks artifact content as untrusted, and the tools only reach the allowed list.
  There is no tool that deletes an artifact. Every edit is a version, so Undo is one click.
- **Ownership** is checked on every public call. Internal calls are bound to a running reply by
  `X-Run-Id`: the user comes from that reply's conversation, and the artifact must be in that
  conversation's allowed list (see API).
- **Rendering:** no raw HTML; safe link schemes. Designs run only in a sandboxed iframe.
- **Limits:** 200 KB per artifact, a cap on artifacts per user, versions trimmed to 50.

## Risks

- **Vietnamese input in Slate.** The biggest one; the Phase 0 gate.
- **Bundle size.** The editor is lazy loaded and only on the artifact page.
- **Markdown loses colours and columns** when the assistant rewrites a block (see Storage). The merge
  keeps the rest.
- **Two writers** (user and assistant). The version check and the apply-or-keep banner handle it;
  there is no live merging.
- **React Compiler and an imperative editor.** Check every file; no `use no memo`.
- **Slate is 0.x, and Plate pins its own `slate-react`.** Pin exact versions; one copy of Slate in the page.
- **Two chats editing one artifact.** The version check rejects a stale write and the model re-reads; there is no live merging.
- **Narrow screens.** The side panel becomes a full-screen sheet.
