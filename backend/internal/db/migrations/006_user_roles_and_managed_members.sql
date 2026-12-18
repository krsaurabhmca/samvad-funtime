ALTER TABLE users ADD COLUMN role VARCHAR(24) NOT NULL DEFAULT 'user' AFTER avatar_url;
ALTER TABLE users ADD COLUMN created_by BIGINT UNSIGNED NULL AFTER role;
ALTER TABLE users ADD INDEX idx_users_role (role, created_by);
