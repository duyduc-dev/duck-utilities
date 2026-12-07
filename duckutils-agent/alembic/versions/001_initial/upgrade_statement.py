"""SQL applied by 001_initial."""

CREATE_JOBS = """
CREATE TYPE job_source AS ENUM ('USER', 'SYSTEM');
CREATE TYPE job_status AS ENUM ('PENDING', 'RUNNING', 'COMPLETED', 'FAILED', 'CANCELLED');

CREATE TABLE jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    parent_job_id UUID REFERENCES jobs (id) ON DELETE CASCADE,
    step_order INTEGER,
    job_type VARCHAR(50) NOT NULL,
    thread_id VARCHAR(64),
    source job_source NOT NULL,
    user_id UUID REFERENCES agent_users (id) ON DELETE CASCADE,
    status job_status NOT NULL DEFAULT 'PENDING',
    payload JSONB NOT NULL DEFAULT '{}',
    result JSONB,
    error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    CONSTRAINT ck_jobs_user_source_has_user CHECK (source <> 'USER' OR user_id IS NOT NULL)
);

CREATE INDEX ix_jobs_user_id_created_at ON jobs (user_id, created_at);
CREATE INDEX ix_jobs_job_type_status ON jobs (job_type, status);
CREATE INDEX ix_jobs_thread_id ON jobs (thread_id);
CREATE INDEX ix_jobs_parent_job_id ON jobs (parent_job_id, step_order);
"""

CREATE_PDF_TRANSLATIONS = """
CREATE TABLE pdf_translations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id UUID NOT NULL UNIQUE,
    user_id UUID REFERENCES agent_users (id) ON DELETE CASCADE,
    source_language VARCHAR(10) NOT NULL DEFAULT 'en',
    target_language VARCHAR(10) NOT NULL DEFAULT 'vi',
    original_filename VARCHAR(512) NOT NULL,
    file_size_bytes BIGINT NOT NULL,
    total_pages INTEGER NOT NULL DEFAULT 0,
    processed_pages INTEGER NOT NULL DEFAULT 0,
    storage_bucket VARCHAR(255) NOT NULL,
    storage_key VARCHAR(512) NOT NULL,
    output_storage_key VARCHAR(512)
);

CREATE INDEX ix_pdf_translations_user_id ON pdf_translations (user_id);
"""

CREATE_PDF_TRANSLATION_PAGES = """
CREATE TABLE pdf_translation_pages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    translation_id UUID NOT NULL REFERENCES pdf_translations (id) ON DELETE CASCADE,
    page_number INTEGER NOT NULL,
    original_text TEXT,
    translated_text TEXT,
    status VARCHAR(50) NOT NULL DEFAULT 'pending',
    error TEXT,
    processing_time_ms INTEGER,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_pdf_translation_pages_translation_page UNIQUE (translation_id, page_number)
);
"""

CREATE_AGENT_USERS = """
CREATE TABLE agent_users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id VARCHAR(255) NOT NULL UNIQUE,
    email VARCHAR(255),
    display_name VARCHAR(255),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    preferences JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
"""

UPGRADE_STATEMENTS = [
    CREATE_AGENT_USERS,
    CREATE_JOBS,
    CREATE_PDF_TRANSLATIONS,
    CREATE_PDF_TRANSLATION_PAGES,
]
