-- Artifacts of a user: documents, sheets, slides and designs made by the assistant or by the user.
CREATE TABLE agent_artifacts (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type VARCHAR(10) NOT NULL CHECK (type IN ('DOC', 'SHEET', 'SLIDES', 'DESIGN', 'CODE')),
    title VARCHAR(255) NOT NULL,
    content_json JSONB, -- the document of the editor; NULL until the editor has saved it once
    content_text TEXT NOT NULL DEFAULT '', -- what the model reads and writes
    json_version INT, -- the version content_json belongs to; below `version` means it is stale
    version INT NOT NULL DEFAULT 1, -- +1 on every save; the check against two writers
    schema_version INT NOT NULL DEFAULT 1, -- the shape of content_json for this type
    pinned BOOLEAN NOT NULL DEFAULT FALSE,
    origin_conversation_id UUID REFERENCES agent_conversations(id) ON DELETE SET NULL, -- where it was made; only for "Show chat", not an owner
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_opened_at TIMESTAMP WITH TIME ZONE
);

CREATE INDEX idx_agent_artifacts_user_updated ON agent_artifacts(user_id, updated_at DESC);
CREATE INDEX idx_agent_artifacts_user_opened ON agent_artifacts(user_id, last_opened_at DESC NULLS LAST);
CREATE INDEX idx_agent_artifacts_user_type ON agent_artifacts(user_id, type);
CREATE INDEX idx_agent_artifacts_origin_conversation ON agent_artifacts(origin_conversation_id);

-- Snapshots for history and Undo. Not every save: autosave runs about once a second, so a snapshot is
-- taken when the author changes, when the last one is over 5 minutes old, before an assistant edit,
-- and when the user restores. Version numbers therefore have gaps. The last 50 per artifact are kept.
CREATE TABLE agent_artifact_versions (
    artifact_id UUID NOT NULL REFERENCES agent_artifacts(id) ON DELETE CASCADE,
    version INT NOT NULL,
    content_json JSONB,
    content_text TEXT NOT NULL,
    author VARCHAR(10) NOT NULL CHECK (author IN ('USER', 'ASSISTANT')),
    message_id UUID REFERENCES agent_conversation_messages(id) ON DELETE SET NULL, -- the reply that wrote it
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (artifact_id, version)
);

-- The artifacts a conversation may read and edit (its allowed list). Many conversations can use one artifact,
-- and one conversation can use many. A row is added when a message is sent with the artifact (created by the
-- reply, pasted as a link, chosen in the right panel, or mentioned with @); viewing it adds nothing.
CREATE TABLE agent_conversation_artifacts (
    agent_conversation_id UUID NOT NULL REFERENCES agent_conversations(id) ON DELETE CASCADE,
    artifact_id UUID NOT NULL REFERENCES agent_artifacts(id) ON DELETE CASCADE,
    linked_via VARCHAR(10) NOT NULL CHECK (linked_via IN ('CREATED', 'LINK', 'PICKER', 'MENTION')),
    linked_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (agent_conversation_id, artifact_id)
);

CREATE INDEX idx_agent_conversation_artifacts_artifact ON agent_conversation_artifacts(artifact_id);

-- Which artifacts a reply made or changed, and the versions around it. Used for the card in the reply
-- and for Retry, which first puts the artifact back to version_before.
CREATE TABLE agent_conversation_message_artifacts (
    message_id UUID NOT NULL REFERENCES agent_conversation_messages(id) ON DELETE CASCADE,
    artifact_id UUID NOT NULL REFERENCES agent_artifacts(id) ON DELETE CASCADE,
    action VARCHAR(10) NOT NULL CHECK (action IN ('CREATED', 'UPDATED')),
    version_before INT, -- NULL for CREATED
    version_after INT NOT NULL,
    PRIMARY KEY (message_id, artifact_id)
);

CREATE INDEX idx_agent_conversation_message_artifacts_artifact ON agent_conversation_message_artifacts(artifact_id);

-- The artifact (and the selected passage) the user chose when sending the message. Kept with the message
-- so Retry and Edit use the same target.
ALTER TABLE agent_conversation_messages ADD COLUMN artifact_context JSONB; -- {"artifactId": "...", "selection": "..."}
