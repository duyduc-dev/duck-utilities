-- What a memory document held before each update or delete. A deleted document is one that has versions and no row
-- in agent_user_memories, so memory_id references nothing.
CREATE TABLE agent_user_memory_versions (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    memory_id UUID NOT NULL,
    category VARCHAR(10) NOT NULL CHECK (category IN ('you', 'topic', 'area', 'person')),
    title VARCHAR(80) NOT NULL,
    description VARCHAR(200) NOT NULL DEFAULT '',
    content TEXT NOT NULL,
    replaced_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_agent_user_memory_versions_memory ON agent_user_memory_versions(user_id, memory_id, replaced_at);
CREATE INDEX idx_agent_user_memory_versions_replaced ON agent_user_memory_versions(replaced_at);

-- Changes of a reply that wait for the user's confirmation. The title is that of the document after the change, or
-- of the one to delete; content is null for a delete.
CREATE TABLE agent_user_memory_suggestions (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    conversation_id UUID NOT NULL REFERENCES agent_conversations(id) ON DELETE CASCADE,
    message_id UUID NOT NULL REFERENCES agent_conversation_messages(id) ON DELETE CASCADE,
    memory_id UUID NOT NULL,
    action VARCHAR(6) NOT NULL CHECK (action IN ('add', 'update', 'delete')),
    category VARCHAR(10) NOT NULL CHECK (category IN ('you', 'topic', 'area', 'person')),
    title VARCHAR(80) NOT NULL,
    description VARCHAR(200) NOT NULL DEFAULT '',
    content TEXT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX uq_agent_user_memory_suggestions_title
    ON agent_user_memory_suggestions(user_id, lower(title));
CREATE INDEX idx_agent_user_memory_suggestions_message ON agent_user_memory_suggestions(message_id);
