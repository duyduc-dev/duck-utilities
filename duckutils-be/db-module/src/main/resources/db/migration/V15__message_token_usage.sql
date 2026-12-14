-- The model tokens a reply used, over all its model calls. Null for user messages, for replies without a count and
-- for messages from before this migration or from an import.
ALTER TABLE agent_conversation_messages
    ADD COLUMN input_tokens BIGINT,
    ADD COLUMN output_tokens BIGINT;
