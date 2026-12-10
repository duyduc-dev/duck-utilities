# Chat (claude.ai-like): plan for slice 1

Status: plan, waiting for approval. Nothing is implemented yet.

## Goal

A user opens or creates a conversation, sends a message, and the LLM reply streams back. Both
messages are saved.

Out of scope for now: attachments, regenerate, edit, stop, rename. The frontend already has code for
them; it stays unused until a later slice.

## Where things stand

- **Frontend** (`duckutils-fe`): the Chat screen is done (`4f7b3e0`). Its API calls are in
  `src/api/chat/`. They use `/v1/chats`, which changes to `/v1/conversations` (see API); the
  response and event shapes in `models.ts` stay the contract.
- **Backend** (`duckutils-be`): nothing for chat yet.
- **Agent** (`duckutils-agent`): has `/chat/stream`, `ChatService` and workflows, but no plain
  conversation flow. It has an LLM layer in `src/llm/` (providers, catalog, factory) and a default
  model in its settings. `src/memory/` is empty.

## Naming

The database, the backend code and the API paths use `conversation`. The frontend keeps its `Chat`
names for types and screens; only the URLs in `src/api/chat/` change.

## Database (backend-owned)

File: `duckutils-be/db-module/src/main/resources/db/migration/V5__conversations.sql`

```sql
CREATE TABLE conversations (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL DEFAULT 'New chat',
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP   -- bumped on every message
);
CREATE INDEX idx_conversations_user_updated ON conversations(user_id, updated_at DESC);

CREATE TABLE conversation_messages (
    id UUID PRIMARY KEY,
    conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    seq BIGINT GENERATED ALWAYS AS IDENTITY,                    -- strict order inside a conversation
    role VARCHAR(10) NOT NULL CHECK (role IN ('user','assistant')),
    content TEXT NOT NULL DEFAULT '',
    status VARCHAR(20) NOT NULL,                                -- completed | running | stopped | failed
    model_id VARCHAR(100),                                      -- assistant messages only
    error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_conversation_messages_conversation_seq ON conversation_messages(conversation_id, seq);
-- at most one reply being written per conversation
CREATE UNIQUE INDEX uq_conversation_messages_running ON conversation_messages(conversation_id) WHERE status = 'running';
```

Decisions:

- **Models:** no table. The agent's provider and default model are the source (see Models).
- **Agent:** no tables. The backend sends the full history on every call. The assistant message id
  is the run id.
- **Streaming writes:** the assistant row is created as `running` and its text is flushed about
  once a second. A reload then shows the partial reply. A scheduler, like `AgentTaskSyncScheduler`,
  marks any `running` message with no live stream as `failed`.
- **Search:** titles only, with `ILIKE`.
- **Later:** attachments get their own `conversation_attachments` table and a nullable
  `attachment_id` on messages.

## API

| Call | Purpose |
|---|---|
| `GET /v1/models` | Models offered; the agent's default is marked |
| `GET /v1/conversations?query=` | List, newest first, optional title search |
| `POST /v1/conversations` | Create a conversation |
| `GET /v1/conversations/{id}` | One conversation with its messages |
| `DELETE /v1/conversations/{id}` | Delete |
| `POST /v1/conversations/{id}/messages` | Send a message; reply streams as SSE |

SSE events: `message_started {userMessage, assistantMessageId}`, `delta {text}`,
`completed {assistantMessage}`, `title {title}`, `error {message}`.

All calls are user-scoped (JWT). `/v1/models` is unchanged.

## Flow

Open the screen: `GET /v1/models` (backend asks the agent's catalog, default marked) and
`GET /v1/conversations` (user's conversations, newest first).

New conversation: `POST /v1/conversations` inserts a row titled "New chat" and returns it.

Send a message, `POST /v1/conversations/{id}/messages {content, modelId}`:

1. The backend checks the conversation belongs to the user.
2. It saves the user message (`completed`) and an empty assistant message (`running`; its id is the run id).
3. SSE `message_started {userMessage, assistantMessageId}`.
4. It loads the history (completed messages by `seq`, within the context budget) and calls the agent.
5. The agent streams text deltas from the LLM. For each one the backend sends SSE `delta {text}`,
   appends the text, and flushes it to the row about once a second.
6. At the end the assistant message becomes `completed`; SSE `completed {assistantMessage}`.
7. First message only: the backend asks the agent for a title, saves it, sends SSE `title {title}`.
8. `conversations.updated_at` is bumped.

Failure: the assistant message becomes `failed` with its error; SSE `error {message}`. A reload
mid-reply returns the partial text with status `running`. After a backend restart the scheduler marks
orphaned `running` messages `failed`. A second send during a reply is rejected (one-running-reply index).

Open: `GET /v1/conversations/{id}` returns the conversation with messages by `seq`.
Delete: `DELETE /v1/conversations/{id}`; messages are deleted with it.

## Models

The agent's default provider and model are used first. A request may name another model from the
agent's catalog.

- The agent exposes the models its catalog offers, default marked, on a small endpoint.
- `GET /v1/models` in the backend calls it and maps the result to `{id, name, note}`.
- A message without `modelId` uses the agent's default.

## Memory (what the LLM remembers)

- The database is the memory. On every send the backend loads the conversation's `completed`
  messages ordered by `seq` and passes them to the agent as `[{role, content}]` plus the new message.
- The agent is stateless: no thread state and no checkpoints for chat.
- The agent has no conversation or message tables. It still writes a run record (`RunRecordService`,
  `agent_workspace` schema) for every run started through `ChatService`; keep it, because the
  assistant message id is the run id and `stop` needs it later. The chat workflow must not keep the
  history in LangGraph checkpoints or in the run record's payload, so the backend's copy is the only
  one. The `py-agent` task first checks what `ChatService` and `RunRecordService` actually save.
- Failed and stopped replies are skipped. A running reply cannot exist when a new message is sent
  (one-running-reply index).
- Slice 1 keeps the most recent messages that fit a configured budget (rough token count: characters
  divided by 4) and always includes the first message. No summarizing.
- Later: a summary of old messages (needs a `summary` column on `conversations`) and long-term
  memory across conversations (separate feature, lives in the agent's `src/memory/`).

## Steps

1. **`py-agent`:** add a `chat` workflow. It takes the history and an optional model id, calls the
   LLM through the existing factory, and streams text deltas. It can also return a short title. It
   exposes the model list. It first checks what `ChatService` and `RunRecordService` save for a
   run, keeps the run record, and stores no message text in its database (see Memory). It then reports the exact contract: URLs, request JSON, event names,
   how a title is obtained, error and stop behaviour. Add tests.
2. **`backend`:** the migration above and the conversation module (service interface plus
   implementation, facade in core, modules independent). Entities `Conversation` and
   `ConversationMessage`, repositories, services, the controller, SSE, persistence, the title from
   the first message, the context budget, the orphan scheduler. The agent call sits behind an
   interface in the agent module. Add tests.
3. **`backend`, after step 1:** connect the agent's stream and models endpoint, and translate its
   events into the frontend's events.
4. **`frontend`:** change the URLs in `src/api/chat/` from `/v1/chats` to `/v1/conversations`; once
   the backend runs, check every call against the real API and fix any mismatch.
5. **Leader:** review each result and run all three servers (`/start-fcc`, `/start-agent`,
   `/start-fe`) for an end-to-end check.

Steps 1 and 2 run in parallel. Step 3 waits for the agent's contract.

## Open question

- Should each agent commit its own work to main, or should the leader commit after reviewing?
  Default: the leader reviews first and commits.
