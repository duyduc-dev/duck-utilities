-- Chats imported from another assistant remember where they came from, so the same chat is not imported twice.
-- Both columns are null for conversations made here.
ALTER TABLE agent_conversations
    ADD COLUMN import_source VARCHAR(20),
    ADD COLUMN external_id VARCHAR(255);

-- Deleting a conversation removes its row, so it can be imported again
CREATE UNIQUE INDEX uq_agent_conversations_import
    ON agent_conversations(user_id, import_source, external_id) WHERE external_id IS NOT NULL;
