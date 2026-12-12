ALTER TABLE messages
    ADD COLUMN forwarded_from_id BIGINT UNSIGNED NULL AFTER reply_to_id;
