-- Images placed in an artifact (a document). The bytes live in the storage module (bucket 'artifact-assets'), found
-- by storage_path, the way the files of a chat message do; the row keeps the file's own metadata. An image belongs
-- to one artifact and goes with it. The document refers to an image as "asset:{id}".
CREATE TABLE agent_artifact_assets (
    id UUID PRIMARY KEY,
    artifact_id UUID NOT NULL REFERENCES agent_artifacts(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    file_name VARCHAR(255) NOT NULL, -- as the user named it
    content_type VARCHAR(100) NOT NULL, -- found from the content, not from the upload
    size_bytes BIGINT NOT NULL,
    storage_path VARCHAR(255) NOT NULL, -- path inside the 'artifact-assets' bucket: {id}.{ext}
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_agent_artifact_assets_artifact ON agent_artifact_assets(artifact_id);
CREATE INDEX idx_agent_artifact_assets_user ON agent_artifact_assets(user_id);
