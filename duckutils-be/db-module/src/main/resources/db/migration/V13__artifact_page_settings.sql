-- How a document is laid out on the page (font, margins, ...). Null until the user sets it. It is not part of the
-- content: versions do not keep it.
ALTER TABLE agent_artifacts ADD COLUMN page_settings JSONB;
