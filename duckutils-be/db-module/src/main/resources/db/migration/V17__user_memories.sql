-- The memory of a user: titled Markdown documents in categories, kept across chats.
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
