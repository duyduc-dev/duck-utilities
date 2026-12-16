-- A reply being written in place of another one points to it, until it is saved and the old one is removed.
ALTER TABLE agent_conversation_messages
    ADD COLUMN replaces_message_id UUID REFERENCES agent_conversation_messages(id) ON DELETE SET NULL;
