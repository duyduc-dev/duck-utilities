-- Conversations of a user with the agent. The database is the only memory of a conversation: the backend sends the
-- history to the agent on every message, and the agent keeps no copy of it.
CREATE TABLE agent_conversations (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL DEFAULT 'New chat',
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP -- bumped on every message
);

CREATE INDEX idx_agent_conversations_user_updated ON agent_conversations(user_id, updated_at DESC);

CREATE TABLE agent_conversation_messages (
    id UUID PRIMARY KEY, -- of an assistant message, also the id of its run on the agent
    agent_conversation_id UUID NOT NULL REFERENCES agent_conversations(id) ON DELETE CASCADE,
    seq BIGINT GENERATED ALWAYS AS IDENTITY, -- strict order inside a conversation
    role VARCHAR(10) NOT NULL CHECK (role IN ('USER', 'ASSISTANT')),
    content TEXT NOT NULL DEFAULT '',
    status VARCHAR(20) NOT NULL CHECK (status IN ('COMPLETED', 'RUNNING', 'STOPPED', 'FAILED')),
    model_id VARCHAR(100), -- assistant messages only
    error TEXT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_agent_conversation_messages_agent_conversation_seq ON agent_conversation_messages(agent_conversation_id, seq);

-- At most one reply being written per conversation
CREATE UNIQUE INDEX uq_agent_conversation_messages_running
    ON agent_conversation_messages(agent_conversation_id) WHERE status = 'RUNNING';
