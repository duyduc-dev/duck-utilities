-- Which token a refresh token replaced, so a client that lost the answer of a refresh can ask again for a moment
ALTER TABLE refresh_tokens ADD COLUMN rotated_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE refresh_tokens ADD COLUMN rotated_from UUID;
CREATE INDEX idx_refresh_tokens_rotated_from ON refresh_tokens(rotated_from);
