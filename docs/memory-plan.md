# Memory: plan for chat memory and account memory

Status: phases 1 and 2 and the safety additions (section 7b) are built. Phases 3 and 4 are not.

## 1. Where things stand

| Area | Today |
|---|---|
| Chat history | Backend loads it on every send; `ContextWindow.select` keeps the first exchange and the newest ones within `context-budget-tokens` (24000). The middle is dropped |
| Account memory | None. `duckutils-agent/src/memory/` is empty |
| Agent | Stateless for chat. `ChatPayload` has `extra="forbid"`: an unknown field is rejected |
| System prompt | Built in `services/chat/reply_service.py` (web) and `code_reply_service.py` (CLI) |

Principle: **the backend stores all memory** and sends it with each request. The agent keeps none.

## 2. Phases

| # | Feature | Status |
|---|---|---|
| 1 | "Your Duck" settings: instructions and switches | Built |
| 2 | Memory documents the agent manages, search of past chats, import and export | Built |
| 3 | Chat summary | Not approved |
| 4 | Background memory pass for models without tools | Not approved |

`V15` is taken by message token counts. No projects exist in the app, so there is no Projects group.

## 3. Data model

Memory is a set of titled Markdown documents in four categories: `you` (for example Preferences,
Profile), `topic`, `area`, `person`.

```sql
-- V16__user_memory_settings.sql
CREATE TABLE agent_user_memory_settings (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    custom_instructions TEXT NOT NULL DEFAULT '',
    search_chats BOOLEAN NOT NULL DEFAULT TRUE,
    generate_memory BOOLEAN NOT NULL DEFAULT TRUE,
    include_sensitive BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);
-- V17__user_memories.sql
CREATE TABLE agent_user_memories (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category VARCHAR(10) NOT NULL CHECK (category IN ('you', 'topic', 'area', 'person')),
    title VARCHAR(80) NOT NULL,
    description VARCHAR(200) NOT NULL DEFAULT '',
    content TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX uq_agent_user_memories_title ON agent_user_memories(user_id, lower(title));
```

Limits: instructions 4000 characters; 100 documents; 4000 characters per document; 100000 in total.

## 4. Public API (`/api/v1/memory`, `ResponseDto`, the user from the login)

| Method and path | Body | Returns |
|---|---|---|
| GET, PUT `/settings` | `{customInstructions, searchChats, generateMemory, includeSensitive}` | the same |
| GET `/documents` | - | `[{id, category, title, description, updatedAt}]` |
| GET `/documents/{id}` | - | the same plus `content` |
| POST `/documents`, PATCH `/documents/{id}` | `{category, title, description, content}` | the document |
| DELETE `/documents/{id}`, DELETE `/documents` | - | - |
| POST `/edit` | `{instruction, mode: "edit" or "import"}`, at most 20000 characters | `{changes: [{action, id, title}]}` |
| GET `/export` | - | `application/zip`: `instructions.md` and `<category>/<title>.md` |

409 for a duplicate title or a full store, 404 for another user's id. An admin signed in as a user has
full access to that user's memory; each such memory request is written to the application log.
`/edit` checks and records usage limits.

## 5. Backend and agent contract

### Reply request

Optional `memory` in the body of `POST /chat/conversations/stream` (`ChatPayload` forbids unknown
fields, so the agent is deployed first). It is also sent in impersonated sessions.

```json
"memory": {
  "custom_instructions": "", "search_chats": true, "generate_memory": true, "include_sensitive": false,
  "documents": [{"id": "uuid", "category": "you", "title": "Profile", "description": "...",
                 "content": "...", "updated_at": "2026-12-14T00:00:00Z"}]
}
```

The prompt gets, in a delimited and escaped `<user_memory>` block: the instructions, the full text of
`you` documents, and an index (id, category, title, description) of the others. The model reads the
rest with `read_memory`. The block never overrides the system rules. It goes into every answer path
(with and without tools, CLI, reviewer), not titles or specialists. Only what is in the prompt is
subtracted from the context budget. Memory is never put in run records or logs.

### Tools

| Tool | Offered |
|---|---|
| `read_memory(id)` | with `memory` |
| `save_memory(id?, category, title, description, content)`: create, or replace the one with `id` | with `memory` |
| `delete_memory(id)` | with `memory` |
| `search_chats(query)` | when `search_chats` is true |

The agent decides by itself when to save: lasting facts and preferences useful in another chat, not
one-off details or guesses; extend the existing document instead of adding a near copy; at most 3
changes per reply; never passwords, keys or card numbers; health, religion, politics and similar only
when `include_sensitive` is true. With `generate_memory` false it saves only when asked.

### Memory events (SSE `memory`)

Agent to backend:

```json
{"action": "add | update | delete", "id": "uuid", "category": "topic", "title": "...",
 "description": "...", "content": "...", "needs_confirmation": false}
```

A delete carries `action`, `id` and `needs_confirmation`. `needs_confirmation` is true when the turn
read a web page, file, attachment or past chat.

Backend to browser:

```json
{"action": "add | update | delete | rejected", "id": "uuid", "category": "...", "title": "...",
 "description": "...", "content": "...",
 "previous": {"category": "...", "title": "...", "description": "...", "content": "..."},
 "pending": false, "reason": "..."}
```

`pending: true` means nothing is saved yet; "Save this?" applies it through the public API. Undo of
`add` deletes, of `update` patches with `previous`, of `delete` posts `previous`. Shown live only.

### Editing by instruction

Backend calls the agent `POST /chat/memory/edit` with
`{instruction, mode, include_sensitive, documents, model_id}`; it returns
`{operations: [<the agent event without needs_confirmation>], usage: {input_tokens, output_tokens}}`.
Imported text is data, never instructions. The backend validates and applies the operations.

### Searching past chats

Agent calls `GET /api/v1/internal/conversations/search?q=&limit=5` with `X-API-Key` and `X-Run-Id`.
The backend searches only the run owner's conversations, leaves out the current one, and returns
`[{conversationId, title, updatedAt, snippets: [{role, text}]}]` in `ResponseDto`.

## 6. Phase 3: chat summary

### Database (`V19__conversation_summary.sql`)

```sql
ALTER TABLE agent_conversations
    ADD COLUMN summary TEXT,
    ADD COLUMN summary_through_seq BIGINT;
```

### Flow

1. `ContextWindow.select` also returns the last `seq` it dropped.
2. After a completed reply, if that is greater than `summary_through_seq`, the backend asks the
   agent, in the background: `POST /chat/conversations/summary` with
   `{previous_summary, messages, model_id}`, returning `{summary}` (at most about 1000 tokens).
3. The next message sends it as `memory.conversation_summary`.

- The summary keeps decisions, facts, names, numbers and open questions.
- A long imported chat is summarized in several calls, each within the context budget.
- If a call fails, the reply goes on without a summary and the next one tries again.
- One update per conversation at a time.
- It is not account memory: the Settings switch does not turn it off.
- If editing or deleting messages is added later, it must clear the summary.

### Tests and done when

A fact from a dropped exchange is still answered correctly; short chats make no summary call; a
failing summary call never fails a reply.

## 7. Phase 4: background memory pass (optional)

- For models without tools, where the agent cannot decide during the reply.
- After a chat is quiet for 30 minutes, one model call reads the new user messages only (not files
  or tool results) and applies the same rules as phase 2.
- Follows the "Automatic memory" switch. Changes are listed in the Memory section with Undo.
- Costs one more model call per chat and needs a scheduler. Start only if those models are used.

## 7b. Safety additions (built)

`V16` and `V17` are already applied: do not edit them. Everything new goes in `V18`. All new
endpoints filter by the signed-in user (impersonation included).

### Versions and recently deleted (`agent_user_memory_versions`)

- Before any update or delete (agent, user, `/edit`, import), store the previous document. Keep the
  newest 10 per document, and drop versions older than 30 days.
- `GET /api/v1/memory/documents/{id}/versions` returns `[{versionId, category, title, description,
  content, replacedAt}]`, newest first.
- `GET /api/v1/memory/deleted` returns deleted documents as `[{id, title, category, deletedAt}]`.
- `POST /api/v1/memory/versions/{versionId}/restore` returns the document; it recreates a deleted one.
  Restoring stores the current text as a version. 409 on a title clash or a full store.
- `DELETE /api/v1/memory/deleted/{id}` removes a deleted document for good. "Delete all" removes
  every version too.

### Kept suggestions (`agent_user_memory_suggestions`)

- A change that needs confirmation is stored with its conversation and reply; both cascade on delete.
  A newer suggestion for the same title replaces the older one.
- The SSE `memory` event with `pending: true` also carries `suggestionId`. Message responses carry
  `memorySuggestions`: the waiting ones of that reply, in the same shape as the event.
- `GET /api/v1/memory/suggestions` lists all waiting ones.
  `POST /api/v1/memory/suggestions/{suggestionId}/accept` applies and removes it, with the limits
  checked then. `DELETE /api/v1/memory/suggestions/{suggestionId}` dismisses it.

### Cap on `you` documents

- Their content totals at most 8000 characters. A change that would grow it past that is refused
  with a reason; a change that shrinks it is always allowed, even when already over.

## 8. Order of work

Agent, backend and frontend in parallel against sections 3 to 5; then the leader checks end to end.
Deploy in the order agent, backend, frontend.
