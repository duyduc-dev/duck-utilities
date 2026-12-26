-- DATA, run by hand. Flyway never runs this file (it only scans db/migration).
--
-- Renames the feature flag "herdr_chat" to "claude_agent" (FeatureFlagKey.CLAUDE_AGENT). When it is on, the chat model
-- picker shows the Claude models and the chat is answered with Claude Code (the Claude agent).
-- The enabled and audience values of the row stay as they are, and so do the listed users (they point at the flag id).
-- Safe to run again, and safe when claude_agent already exists: then that row is kept and the herdr_chat row
-- (with its listed users) is deleted.
--
-- Run it when the backend with the new key is deployed (from the repo root; use your own host, user and database):
--   psql -h localhost -U root -d duckutils -v ON_ERROR_STOP=1 -f duckutils-be/db-module/src/main/resources/db/data/20261226_rename_herdr_chat_to_claude_agent.sql
-- On the server, inside the postgres container:
--   docker exec -i postgres psql -U root -d duckutils -v ON_ERROR_STOP=1 < duckutils-be/db-module/src/main/resources/db/data/20261226_rename_herdr_chat_to_claude_agent.sql
--
-- The tables are in the schema DATABASE_SCHEMA ("workspace" unless set otherwise): change the next line if yours differs.
SET search_path TO workspace, public;

BEGIN;

-- 1. claude_agent does not exist yet: rename the row
UPDATE feature_flags
SET flag_key    = 'claude_agent',
    description = 'Show the Claude models in the chat and answer with Claude Code (the Claude agent)'
WHERE flag_key = 'herdr_chat'
  AND NOT EXISTS (SELECT 1 FROM feature_flags WHERE flag_key = 'claude_agent');

-- 2. claude_agent already exists: keep it and drop the old row
DELETE FROM feature_flags
WHERE flag_key = 'herdr_chat'
  AND EXISTS (SELECT 1 FROM feature_flags WHERE flag_key = 'claude_agent');

COMMIT;
