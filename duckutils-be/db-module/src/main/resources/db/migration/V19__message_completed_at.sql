-- When a reply ended, completed or failed. Null for user messages, for running replies and for messages from before
-- this migration or from an import.
ALTER TABLE agent_conversation_messages
    ADD COLUMN completed_at TIMESTAMPTZ;
