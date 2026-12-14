-- What a user told the assistant to do in every chat, and what it may do with their memory. No row means: no
-- instructions, past chats may be searched, memory is written, sensitive details are left out.
CREATE TABLE agent_user_memory_settings (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    custom_instructions TEXT NOT NULL DEFAULT '',
    search_chats BOOLEAN NOT NULL DEFAULT TRUE,
    generate_memory BOOLEAN NOT NULL DEFAULT TRUE,
    include_sensitive BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);
