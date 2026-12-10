-- Login with Google. A user who signs in only with Google has no password, and keeps the id (sub) of
-- their Google account so that a changed email does not create a second user.
ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;
ALTER TABLE users ADD COLUMN google_sub VARCHAR(255) UNIQUE;
ALTER TABLE users ADD COLUMN avatar_url VARCHAR(512);

-- A user can always sign in some way
ALTER TABLE users ADD CONSTRAINT chk_users_sign_in_method
    CHECK (password_hash IS NOT NULL OR google_sub IS NOT NULL);
