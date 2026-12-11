-- A question the assistant asked the user to answer by picking an option (the ask_user tool), saved with the reply
-- that asked it. The question text is also the text of the reply.
ALTER TABLE agent_conversation_messages ADD COLUMN question JSONB; -- {"question": "...", "options": ["...", "..."]}
