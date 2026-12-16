-- Who gets a flag: everyone, only the listed users, or everyone except them. Existing flags stay for everyone.
ALTER TABLE feature_flags ADD COLUMN audience VARCHAR(20) NOT NULL DEFAULT 'ALL'
    CHECK (audience IN ('ALL', 'ONLY_LISTED', 'ALL_EXCEPT_LISTED'));

CREATE TABLE feature_flag_users (
    flag_id UUID NOT NULL REFERENCES feature_flags(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (flag_id, user_id)
);
