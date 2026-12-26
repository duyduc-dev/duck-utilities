-- DATA, run by hand. Flyway never runs this file (it only scans db/migration).
--
-- Adds the feature flag "prompt_cache" (prompt caching of the chat model calls), turned ON for everyone.
-- Safe to run again: a row that exists is left as it is, so a switch an admin has changed stays changed.
--
-- Run (from the repo root; use your own host, user and database):
--   psql -h localhost -U root -d duckutils -v ON_ERROR_STOP=1 -f duckutils-be/db-module/src/main/resources/db/data/20261226_prompt_cache_flag.sql
-- On the server, inside the postgres container:
--   docker exec -i postgres psql -U root -d duckutils -v ON_ERROR_STOP=1 < duckutils-be/db-module/src/main/resources/db/data/20261226_prompt_cache_flag.sql
--
-- The tables are in the schema DATABASE_SCHEMA ("workspace" unless set otherwise): change the next line if yours differs.
SET search_path TO workspace, public;

-- audience is left out: it defaults to ALL (everyone)
INSERT INTO feature_flags (flag_key, enabled, description)
VALUES ('prompt_cache', TRUE,
        'Mark the fixed part of each model call (system prompt and tools) for prompt caching so repeated calls cost less. Turn off if a model rejects it.')
ON CONFLICT (flag_key) DO NOTHING;
