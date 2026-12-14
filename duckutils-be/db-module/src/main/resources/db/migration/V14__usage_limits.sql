-- Limits on the model tokens a user may use in a window of 5 hours ("session") and of 7 days ("week").
-- A null limit means unlimited.

-- The default for everyone: exactly one row
CREATE TABLE usage_settings (
    id SMALLINT PRIMARY KEY CHECK (id = 1),
    session_token_limit BIGINT,
    weekly_token_limit BIGINT
);
INSERT INTO usage_settings (id) VALUES (1);

-- A user with a row here has these limits instead of the default, null again meaning unlimited
CREATE TABLE usage_user_limits (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    session_token_limit BIGINT,
    weekly_token_limit BIGINT
);

-- The latest window of a user and scope. It is over once it is older than the length of its scope.
CREATE TABLE usage_windows (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    scope VARCHAR(10) NOT NULL CHECK (scope IN ('SESSION', 'WEEK')),
    started_at TIMESTAMP WITH TIME ZONE NOT NULL,
    used BIGINT NOT NULL,
    PRIMARY KEY (user_id, scope)
);

-- Given by an admin: the user may clear one window, once, before it expires
CREATE TABLE usage_resets (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    scope VARCHAR(10) NOT NULL CHECK (scope IN ('SESSION', 'WEEK')),
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    used_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_usage_resets_user ON usage_resets(user_id, expires_at) WHERE used_at IS NULL;
