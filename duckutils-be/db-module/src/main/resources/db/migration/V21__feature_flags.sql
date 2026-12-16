-- A switch an admin turns on or off without a deploy. The key is what the code asks for.
CREATE TABLE feature_flags (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    flag_key VARCHAR(100) NOT NULL UNIQUE,
    enabled BOOLEAN NOT NULL DEFAULT FALSE,
    description VARCHAR(500) NOT NULL,
    updated_by UUID REFERENCES users(id) ON DELETE SET NULL, -- the admin who last changed it, empty for a change made in the database
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO feature_flags (flag_key, enabled, description)
VALUES ('herdr_chat', FALSE, 'Answer the Duck chat with a Claude agent on a server, through Herdr'),
       ('browser_tools', FALSE, 'Let the chat use the user''s own browser through the Duck extension');
