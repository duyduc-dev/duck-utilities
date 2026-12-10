-- Files (images and documents) attached to the messages of a conversation. A row is created when the file is
-- uploaded, with message_id NULL; it is linked to a user message when that message is sent. The bytes live in
-- the storage module (bucket 'chat-attachments'), found by storage_path; the row keeps its own file
-- metadata and does not point to the storage module's tables. Many attachments can belong to one message.
CREATE TABLE agent_conversation_attachments (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    message_id UUID REFERENCES agent_conversation_messages(id) ON DELETE CASCADE, -- NULL until sent
    file_name VARCHAR(255) NOT NULL, -- as the user named it
    content_type VARCHAR(100) NOT NULL, -- found from the content, not from the upload
    size_bytes BIGINT NOT NULL,
    storage_path VARCHAR(255) NOT NULL, -- path inside the 'chat-attachments' bucket: {id}.{ext}
    kind VARCHAR(10) NOT NULL CHECK (kind IN ('IMAGE', 'FILE')),
    position INT NOT NULL DEFAULT 0, -- order inside the message
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_agent_conversation_attachments_message_position
    ON agent_conversation_attachments(message_id, position);
CREATE INDEX idx_agent_conversation_attachments_user ON agent_conversation_attachments(user_id);

-- For the cleanup of uploads that were never sent
CREATE INDEX idx_agent_conversation_attachments_unsent
    ON agent_conversation_attachments(created_at) WHERE message_id IS NULL;

-- For the comparison of the bucket's files with the rows
CREATE INDEX idx_agent_conversation_attachments_storage_path ON agent_conversation_attachments(storage_path);
