-- Storage module tables
-- Buckets table
CREATE TABLE storage_buckets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL UNIQUE,
    display_name VARCHAR(200),
    description VARCHAR(500),
    region VARCHAR(50) NOT NULL DEFAULT 'us-east-1',
    is_public BOOLEAN NOT NULL DEFAULT false,
    is_active BOOLEAN NOT NULL DEFAULT true,
    max_size_bytes BIGINT,
    current_size_bytes BIGINT NOT NULL DEFAULT 0,
    object_count BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_by VARCHAR(100),
    updated_by VARCHAR(100)
);

-- Objects table
CREATE TABLE storage_objects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bucket_id UUID NOT NULL REFERENCES storage_buckets(id) ON DELETE CASCADE,
    path VARCHAR(1024) NOT NULL,
    original_filename VARCHAR(255),
    content_type VARCHAR(100),
    size_bytes BIGINT NOT NULL DEFAULT 0,
    etag VARCHAR(100),
    storage_class VARCHAR(50),
    metadata JSONB DEFAULT '{}',
    is_deleted BOOLEAN NOT NULL DEFAULT false,
    deleted_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_by VARCHAR(100),
    updated_by VARCHAR(100),
    UNIQUE(bucket_id, path)
);

-- Indexes for storage_objects
CREATE INDEX idx_storage_objects_bucket_id ON storage_objects(bucket_id);
CREATE INDEX idx_storage_objects_path ON storage_objects(path);
CREATE INDEX idx_storage_objects_is_deleted ON storage_objects(is_deleted);
CREATE INDEX idx_storage_objects_bucket_deleted ON storage_objects(bucket_id, is_deleted);