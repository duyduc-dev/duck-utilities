-- PDF translations, one row per run of the agent. The row id is also the agent's thread id.
CREATE TABLE pdf_translations (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    file_name VARCHAR(255) NOT NULL,
    source_language VARCHAR(10) NOT NULL,
    target_language VARCHAR(10) NOT NULL,
    status VARCHAR(20) NOT NULL,
    steps JSONB NOT NULL,
    progress_total INTEGER,
    progress_completed INTEGER,
    progress_failed INTEGER,
    page_count INTEGER,
    error TEXT,
    retry_of UUID REFERENCES pdf_translations(id) ON DELETE SET NULL,
    source_path VARCHAR(255) NOT NULL,
    result_path VARCHAR(255),
    last_contact_at TIMESTAMP WITH TIME ZONE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_pdf_translations_user_created ON pdf_translations(user_id, created_at DESC);
CREATE INDEX idx_pdf_translations_status ON pdf_translations(status);
