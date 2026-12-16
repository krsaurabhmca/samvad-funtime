ALTER TABLE users
    ADD COLUMN mobile VARCHAR(24) NULL AFTER email,
    MODIFY COLUMN email VARCHAR(160) NULL,
    ADD UNIQUE KEY uq_users_mobile (mobile);
