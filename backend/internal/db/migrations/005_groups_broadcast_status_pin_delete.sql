ALTER TABLE conversations MODIFY COLUMN type ENUM('direct', 'group', 'broadcast') NOT NULL;
ALTER TABLE conversations ADD COLUMN avatar_url VARCHAR(500) NULL AFTER description;
ALTER TABLE conversations ADD COLUMN only_admins_post TINYINT(1) NOT NULL DEFAULT 0 AFTER avatar_url;

ALTER TABLE conversation_members ADD COLUMN pinned_at DATETIME(3) NULL AFTER last_read_message_id;
ALTER TABLE conversation_members ADD COLUMN cleared_before_message_id BIGINT UNSIGNED NOT NULL DEFAULT 0 AFTER pinned_at;
ALTER TABLE conversation_members ADD COLUMN hidden_at DATETIME(3) NULL AFTER cleared_before_message_id;

CREATE TABLE IF NOT EXISTS statuses (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT UNSIGNED NOT NULL,
    type ENUM('text', 'image') NOT NULL DEFAULT 'text',
    text_body TEXT NULL,
    link_url VARCHAR(1000) NULL,
    bg_color VARCHAR(24) NOT NULL DEFAULT '#008069',
    attachment_id BIGINT UNSIGNED NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    expires_at DATETIME(3) NOT NULL,
    INDEX idx_statuses_user_exp (user_id, expires_at DESC),
    INDEX idx_statuses_exp (expires_at DESC),
    CONSTRAINT fk_statuses_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_statuses_attachment FOREIGN KEY (attachment_id) REFERENCES attachments(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS status_views (
    status_id BIGINT UNSIGNED NOT NULL,
    viewer_id BIGINT UNSIGNED NOT NULL,
    viewed_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (status_id, viewer_id),
    INDEX idx_status_views_status (status_id, viewed_at DESC),
    CONSTRAINT fk_sv_status FOREIGN KEY (status_id) REFERENCES statuses(id) ON DELETE CASCADE,
    CONSTRAINT fk_sv_viewer FOREIGN KEY (viewer_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
