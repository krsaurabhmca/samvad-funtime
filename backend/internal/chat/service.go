package chat

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"

	"github.com/go-sql-driver/mysql"
)

var (
	ErrForbidden = errors.New("not a member of this conversation")
	ErrNotAdmin  = errors.New("admin privileges required")
	ErrNotFound  = errors.New("resource not found")
	ErrBadInput  = errors.New("invalid input")
)

// Broadcaster delivers real-time events to conversation members.
type Broadcaster interface {
	BroadcastToUsers(userIDs []uint64, eventType string, payload any)
	IsOnline(userID uint64) bool
}

// WebhookDispatcher emits asynchronous webhook notifications.
type WebhookDispatcher interface {
	Dispatch(ctx context.Context, userIDs []uint64, eventType string, payload any)
}

// Service implements 1-to-1 and group chat business logic over MySQL.
type Service struct {
	db          *sql.DB
	broadcaster Broadcaster
	webhooks    WebhookDispatcher
}

// NewService constructs a chat Service.
func NewService(database *sql.DB, broadcaster Broadcaster, webhooks WebhookDispatcher) *Service {
	return &Service{
		db:          database,
		broadcaster: broadcaster,
		webhooks:    webhooks,
	}
}

// DirectKey computes the deterministic unique key for a 1-to-1 pair.
func DirectKey(a, b uint64) string {
	if a > b {
		a, b = b, a
	}
	return fmt.Sprintf("%d:%d", a, b)
}

// CreateOrGetDirect finds an existing 1-to-1 conversation or creates a new one atomically.
func (s *Service) CreateOrGetDirect(ctx context.Context, userID, peerID uint64) (Conversation, error) {
	if userID == peerID || peerID == 0 {
		return Conversation{}, ErrBadInput
	}

	var peerExists int
	if err := s.db.QueryRowContext(ctx, "SELECT COUNT(*) FROM users WHERE id = ?", peerID).Scan(&peerExists); err != nil {
		return Conversation{}, err
	}
	if peerExists == 0 {
		return Conversation{}, ErrNotFound
	}

	key := DirectKey(userID, peerID)
	var existingID uint64
	err := s.db.QueryRowContext(ctx, "SELECT id FROM conversations WHERE direct_key = ?", key).Scan(&existingID)
	if err == nil {
		return s.GetConversation(ctx, userID, existingID)
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return Conversation{}, err
	}

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return Conversation{}, err
	}
	defer tx.Rollback()

	res, err := tx.ExecContext(
		ctx,
		`INSERT INTO conversations (type, direct_key, created_by) VALUES ('direct', ?, ?)`,
		key, userID,
	)
	if err != nil {
		var mysqlErr *mysql.MySQLError
		if errors.As(err, &mysqlErr) && mysqlErr.Number == 1062 {
			_ = tx.Rollback()
			if err := s.db.QueryRowContext(ctx, "SELECT id FROM conversations WHERE direct_key = ?", key).Scan(&existingID); err != nil {
				return Conversation{}, err
			}
			return s.GetConversation(ctx, userID, existingID)
		}
		return Conversation{}, err
	}

	convIDInt, _ := res.LastInsertId()
	convID := uint64(convIDInt)

	if _, err := tx.ExecContext(
		ctx,
		`INSERT INTO conversation_members (conversation_id, user_id, role) VALUES (?, ?, 'member'), (?, ?, 'member')`,
		convID, userID, convID, peerID,
	); err != nil {
		return Conversation{}, err
	}

	if err := tx.Commit(); err != nil {
		return Conversation{}, err
	}

	return s.GetConversation(ctx, userID, convID)
}

// CreateGroup creates a group conversation with the creator as admin and initial members.
func (s *Service) CreateGroup(ctx context.Context, creatorID uint64, title, description string, memberIDs []uint64) (Conversation, error) {
	title = strings.TrimSpace(title)
	if title == "" {
		return Conversation{}, ErrBadInput
	}
	desc := strings.TrimSpace(description)
	var descPtr *string
	if desc != "" {
		descPtr = &desc
	}

	uniqueMembers := make(map[uint64]struct{})
	for _, id := range memberIDs {
		if id > 0 && id != creatorID {
			uniqueMembers[id] = struct{}{}
		}
	}

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return Conversation{}, err
	}
	defer tx.Rollback()

	res, err := tx.ExecContext(
		ctx,
		`INSERT INTO conversations (type, title, description, created_by) VALUES ('group', ?, ?, ?)`,
		title, descPtr, creatorID,
	)
	if err != nil {
		return Conversation{}, err
	}
	convIDInt, _ := res.LastInsertId()
	convID := uint64(convIDInt)

	if _, err := tx.ExecContext(
		ctx,
		`INSERT INTO conversation_members (conversation_id, user_id, role) VALUES (?, ?, 'admin')`,
		convID, creatorID,
	); err != nil {
		return Conversation{}, err
	}

	for memberID := range uniqueMembers {
		if _, err := tx.ExecContext(
			ctx,
			`INSERT IGNORE INTO conversation_members (conversation_id, user_id, role) VALUES (?, ?, 'member')`,
			convID, memberID,
		); err != nil {
			return Conversation{}, err
		}
	}

	if err := tx.Commit(); err != nil {
		return Conversation{}, err
	}

	return s.GetConversation(ctx, creatorID, convID)
}

// ListConversations returns all conversations for a user ordered by most recent activity.
func (s *Service) ListConversations(ctx context.Context, userID uint64) ([]Conversation, error) {
	const q = `
		SELECT c.id, c.type, c.title, c.description, c.created_by, c.last_message_at, c.created_at,
		       (SELECT COUNT(*) FROM messages m
		        WHERE m.conversation_id = c.id
		          AND m.deleted_at IS NULL
		          AND m.id > cm.last_read_message_id
		          AND m.sender_id != ?) AS unread_count
		FROM conversations c
		JOIN conversation_members cm ON cm.conversation_id = c.id AND cm.user_id = ?
		ORDER BY COALESCE(c.last_message_at, c.created_at) DESC, c.id DESC`

	rows, err := s.db.QueryContext(ctx, q, userID, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	convs := make([]Conversation, 0)
	for rows.Next() {
		var c Conversation
		if err := rows.Scan(
			&c.ID, &c.Type, &c.Title, &c.Description, &c.CreatedBy,
			&c.LastMessageAt, &c.CreatedAt, &c.UnreadCount,
		); err != nil {
			return nil, err
		}
		convs = append(convs, c)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	for i := range convs {
		members, err := s.loadMembers(ctx, convs[i].ID)
		if err != nil {
			return nil, err
		}
		convs[i].Members = members

		lastMsg, err := s.loadLastMessage(ctx, convs[i].ID)
		if err != nil {
			return nil, err
		}
		convs[i].LastMessage = lastMsg
	}

	return convs, nil
}

// GetConversation loads a single conversation after verifying membership.
func (s *Service) GetConversation(ctx context.Context, userID, convID uint64) (Conversation, error) {
	if ok, _, err := s.membership(ctx, userID, convID); err != nil {
		return Conversation{}, err
	} else if !ok {
		return Conversation{}, ErrForbidden
	}

	var c Conversation
	const q = `
		SELECT c.id, c.type, c.title, c.description, c.created_by, c.last_message_at, c.created_at,
		       (SELECT COUNT(*) FROM messages m
		        WHERE m.conversation_id = c.id
		          AND m.deleted_at IS NULL
		          AND m.id > cm.last_read_message_id
		          AND m.sender_id != ?) AS unread_count
		FROM conversations c
		JOIN conversation_members cm ON cm.conversation_id = c.id AND cm.user_id = ?
		WHERE c.id = ?`
	err := s.db.QueryRowContext(ctx, q, userID, userID, convID).Scan(
		&c.ID, &c.Type, &c.Title, &c.Description, &c.CreatedBy,
		&c.LastMessageAt, &c.CreatedAt, &c.UnreadCount,
	)
	if errors.Is(err, sql.ErrNoRows) {
		return Conversation{}, ErrNotFound
	}
	if err != nil {
		return Conversation{}, err
	}

	c.Members, err = s.loadMembers(ctx, convID)
	if err != nil {
		return Conversation{}, err
	}
	c.LastMessage, err = s.loadLastMessage(ctx, convID)
	if err != nil {
		return Conversation{}, err
	}
	return c, nil
}

// AddGroupMember adds a user to a group conversation (admin only).
func (s *Service) AddGroupMember(ctx context.Context, actorID, convID, targetUserID uint64) error {
	isMember, role, err := s.membership(ctx, actorID, convID)
	if err != nil {
		return err
	}
	if !isMember {
		return ErrForbidden
	}
	if role != "admin" {
		return ErrNotAdmin
	}

	var convType string
	if err := s.db.QueryRowContext(ctx, "SELECT type FROM conversations WHERE id = ?", convID).Scan(&convType); err != nil {
		return ErrNotFound
	}
	if convType != "group" {
		return ErrBadInput
	}

	_, err = s.db.ExecContext(
		ctx,
		`INSERT IGNORE INTO conversation_members (conversation_id, user_id, role) VALUES (?, ?, 'member')`,
		convID, targetUserID,
	)
	return err
}

// RemoveGroupMember removes a member from a group (admin or self-leave).
func (s *Service) RemoveGroupMember(ctx context.Context, actorID, convID, targetUserID uint64) error {
	isMember, role, err := s.membership(ctx, actorID, convID)
	if err != nil {
		return err
	}
	if !isMember {
		return ErrForbidden
	}
	if actorID != targetUserID && role != "admin" {
		return ErrNotAdmin
	}

	var convType string
	if err := s.db.QueryRowContext(ctx, "SELECT type FROM conversations WHERE id = ?", convID).Scan(&convType); err != nil {
		return ErrNotFound
	}
	if convType != "group" {
		return ErrBadInput
	}

	res, err := s.db.ExecContext(
		ctx,
		`DELETE FROM conversation_members WHERE conversation_id = ? AND user_id = ?`,
		convID, targetUserID,
	)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

// SendMessageInput defines parameters for creating a new message.
type SendMessageInput struct {
	ConversationID uint64
	SenderID       uint64
	ClientMsgID    string
	Type           string
	Body           string
	AttachmentID   *uint64
	ReplyToID      *uint64
}

// SendMessage persists a message idempotently and broadcasts it in real time.
func (s *Service) SendMessage(ctx context.Context, in SendMessageInput) (Message, error) {
	ok, _, err := s.membership(ctx, in.SenderID, in.ConversationID)
	if err != nil {
		return Message{}, err
	}
	if !ok {
		return Message{}, ErrForbidden
	}

	msgType := strings.TrimSpace(in.Type)
	if msgType == "" {
		if in.AttachmentID != nil {
			msgType = "document"
		} else {
			msgType = "text"
		}
	}
	switch msgType {
	case "text", "document", "image", "system":
	default:
		return Message{}, ErrBadInput
	}

	body := strings.TrimSpace(in.Body)
	var bodyPtr *string
	if body != "" {
		bodyPtr = &body
	}
	if msgType == "text" && bodyPtr == nil {
		return Message{}, ErrBadInput
	}

	clientID := strings.TrimSpace(in.ClientMsgID)
	var clientIDPtr *string
	if clientID != "" {
		clientIDPtr = &clientID
	}

	// Verify attachment exists if provided, and infer image type if mime starts with image/.
	if in.AttachmentID != nil {
		var mime string
		err := s.db.QueryRowContext(ctx, "SELECT mime_type FROM attachments WHERE id = ?", *in.AttachmentID).Scan(&mime)
		if errors.Is(err, sql.ErrNoRows) {
			return Message{}, ErrBadInput
		}
		if err != nil {
			return Message{}, err
		}
		if in.Type == "" && strings.HasPrefix(mime, "image/") {
			msgType = "image"
		}
	}

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return Message{}, err
	}
	defer tx.Rollback()

	res, err := tx.ExecContext(
		ctx,
		`INSERT INTO messages (conversation_id, sender_id, client_msg_id, type, body, attachment_id, reply_to_id)
		 VALUES (?, ?, ?, ?, ?, ?, ?)`,
		in.ConversationID, in.SenderID, clientIDPtr, msgType, bodyPtr, in.AttachmentID, in.ReplyToID,
	)
	if err != nil {
		var mysqlErr *mysql.MySQLError
		if errors.As(err, &mysqlErr) && mysqlErr.Number == 1062 && clientIDPtr != nil {
			_ = tx.Rollback()
			var existingID uint64
			err := s.db.QueryRowContext(
				ctx,
				"SELECT id FROM messages WHERE sender_id = ? AND client_msg_id = ?",
				in.SenderID, *clientIDPtr,
			).Scan(&existingID)
			if err == nil {
				return s.loadMessageByID(ctx, existingID)
			}
		}
		return Message{}, err
	}

	msgIDInt, _ := res.LastInsertId()
	msgID := uint64(msgIDInt)

	if _, err := tx.ExecContext(
		ctx,
		`UPDATE conversations SET last_message_at = CURRENT_TIMESTAMP(3) WHERE id = ?`,
		in.ConversationID,
	); err != nil {
		return Message{}, err
	}

	if _, err := tx.ExecContext(
		ctx,
		`UPDATE conversation_members
		 SET last_read_message_id = GREATEST(last_read_message_id, ?)
		 WHERE conversation_id = ? AND user_id = ?`,
		msgID, in.ConversationID, in.SenderID,
	); err != nil {
		return Message{}, err
	}

	if err := tx.Commit(); err != nil {
		return Message{}, err
	}

	msg, err := s.loadMessageByID(ctx, msgID)
	if err != nil {
		return Message{}, err
	}

	memberIDs, _ := s.MemberIDs(ctx, in.ConversationID)
	if s.broadcaster != nil && len(memberIDs) > 0 {
		s.broadcaster.BroadcastToUsers(memberIDs, "message.created", msg)
	}
	if s.webhooks != nil && len(memberIDs) > 0 {
		event := "message.created"
		if msg.Attachment != nil {
			event = "document.uploaded"
		}
		s.webhooks.Dispatch(ctx, memberIDs, event, msg)
	}

	return msg, nil
}

// ListMessages returns cursor-paginated messages for a conversation in chronological order.
func (s *Service) ListMessages(ctx context.Context, userID, convID, beforeID uint64, limit int) ([]Message, error) {
	ok, _, err := s.membership(ctx, userID, convID)
	if err != nil {
		return nil, err
	}
	if !ok {
		return nil, ErrForbidden
	}

	if limit <= 0 || limit > 100 {
		limit = 50
	}

	query := `
		SELECT m.id, m.conversation_id, m.sender_id, u.username, u.display_name,
		       m.client_msg_id, m.type, m.body, m.reply_to_id, m.forwarded_from_id, m.created_at, m.edited_at,
		       a.id, a.uploader_id, a.file_name, a.mime_type, a.size_bytes, a.sha256, a.created_at
		FROM messages m
		JOIN users u ON u.id = m.sender_id
		LEFT JOIN attachments a ON a.id = m.attachment_id
		WHERE m.conversation_id = ? AND m.deleted_at IS NULL`

	args := []any{convID}
	if beforeID > 0 {
		query += ` AND m.id < ?`
		args = append(args, beforeID)
	}
	query += ` ORDER BY m.id DESC LIMIT ?`
	args = append(args, limit)

	rows, err := s.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	msgs := make([]Message, 0)
	for rows.Next() {
		msg, err := scanMessageRow(rows)
		if err != nil {
			return nil, err
		}
		msgs = append(msgs, msg)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	// Reverse to chronological order (oldest -> newest) for chat rendering.
	for i, j := 0, len(msgs)-1; i < j; i, j = i+1, j-1 {
		msgs[i], msgs[j] = msgs[j], msgs[i]
	}
	return msgs, nil
}

// SearchMessages searches message body and attachment names inside a conversation.
func (s *Service) SearchMessages(ctx context.Context, userID, convID uint64, q string) ([]Message, error) {
	ok, _, err := s.membership(ctx, userID, convID)
	if err != nil {
		return nil, err
	}
	if !ok {
		return nil, ErrForbidden
	}
	q = strings.TrimSpace(q)
	if q == "" {
		return []Message{}, nil
	}

	like := "%" + q + "%"
	const sqlQuery = `
		SELECT m.id, m.conversation_id, m.sender_id, u.username, u.display_name,
		       m.client_msg_id, m.type, m.body, m.reply_to_id, m.forwarded_from_id, m.created_at, m.edited_at,
		       a.id, a.uploader_id, a.file_name, a.mime_type, a.size_bytes, a.sha256, a.created_at
		FROM messages m
		JOIN users u ON u.id = m.sender_id
		LEFT JOIN attachments a ON a.id = m.attachment_id
		WHERE m.conversation_id = ? AND m.deleted_at IS NULL
		  AND (m.body LIKE ? OR a.file_name LIKE ?)
		ORDER BY m.id DESC
		LIMIT 50`

	rows, err := s.db.QueryContext(ctx, sqlQuery, convID, like, like)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	msgs := make([]Message, 0)
	for rows.Next() {
		msg, err := scanMessageRow(rows)
		if err != nil {
			return nil, err
		}
		msgs = append(msgs, msg)
	}
	return msgs, rows.Err()
}

// EditMessage edits the body of a message sent by userID and broadcasts message.updated.
func (s *Service) EditMessage(ctx context.Context, userID, msgID uint64, newBody string) (Message, error) {
	var convID, senderID uint64
	var msgType string
	var deletedAt sql.NullTime

	err := s.db.QueryRowContext(
		ctx,
		`SELECT conversation_id, sender_id, type, deleted_at FROM messages WHERE id = ?`,
		msgID,
	).Scan(&convID, &senderID, &msgType, &deletedAt)
	if errors.Is(err, sql.ErrNoRows) || deletedAt.Valid {
		return Message{}, ErrNotFound
	}
	if err != nil {
		return Message{}, err
	}
	if senderID != userID {
		return Message{}, ErrForbidden
	}
	if msgType == "system" {
		return Message{}, ErrBadInput
	}

	trimmed := strings.TrimSpace(newBody)
	var bodyPtr *string
	if trimmed != "" {
		bodyPtr = &trimmed
	}
	if msgType == "text" && bodyPtr == nil {
		return Message{}, ErrBadInput
	}

	if _, err := s.db.ExecContext(
		ctx,
		`UPDATE messages SET body = ?, edited_at = CURRENT_TIMESTAMP(3) WHERE id = ?`,
		bodyPtr, msgID,
	); err != nil {
		return Message{}, err
	}

	msg, err := s.loadMessageByID(ctx, msgID)
	if err != nil {
		return Message{}, err
	}

	if s.broadcaster != nil {
		memberIDs, _ := s.MemberIDs(ctx, convID)
		if len(memberIDs) > 0 {
			s.broadcaster.BroadcastToUsers(memberIDs, "message.updated", msg)
		}
	}
	return msg, nil
}

// DeleteSingleMessage soft-deletes a single message by ID.
func (s *Service) DeleteSingleMessage(ctx context.Context, userID, msgID uint64) (uint64, error) {
	var convID uint64
	err := s.db.QueryRowContext(
		ctx,
		`SELECT conversation_id FROM messages WHERE id = ? AND deleted_at IS NULL`,
		msgID,
	).Scan(&convID)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, ErrNotFound
	}
	if err != nil {
		return 0, err
	}

	deleted, err := s.DeleteMessages(ctx, userID, convID, []uint64{msgID})
	if err != nil {
		return 0, err
	}
	if len(deleted) == 0 {
		return 0, ErrForbidden
	}
	return convID, nil
}

// DeleteMessages soft-deletes one or more messages in convID owned by userID (or any if group admin).
func (s *Service) DeleteMessages(ctx context.Context, userID, convID uint64, messageIDs []uint64) ([]uint64, error) {
	ok, role, err := s.membership(ctx, userID, convID)
	if err != nil {
		return nil, err
	}
	if !ok {
		return nil, ErrForbidden
	}

	uniqueIDs := dedupeUints(messageIDs)
	if len(uniqueIDs) == 0 {
		return nil, ErrBadInput
	}

	placeholders := strings.Repeat("?,", len(uniqueIDs))
	placeholders = placeholders[:len(placeholders)-1]

	selectArgs := make([]any, 0, len(uniqueIDs)+1)
	selectArgs = append(selectArgs, convID)
	for _, id := range uniqueIDs {
		selectArgs = append(selectArgs, id)
	}

	rows, err := s.db.QueryContext(
		ctx,
		`SELECT id, sender_id FROM messages WHERE conversation_id = ? AND deleted_at IS NULL AND id IN (`+placeholders+`)`,
		selectArgs...,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	deletable := make([]uint64, 0, len(uniqueIDs))
	for rows.Next() {
		var id, senderID uint64
		if err := rows.Scan(&id, &senderID); err != nil {
			return nil, err
		}
		if senderID == userID || role == "admin" {
			deletable = append(deletable, id)
		}
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if len(deletable) == 0 {
		return nil, ErrForbidden
	}

	delPlaceholders := strings.Repeat("?,", len(deletable))
	delPlaceholders = delPlaceholders[:len(delPlaceholders)-1]
	delArgs := make([]any, 0, len(deletable)+1)
	delArgs = append(delArgs, convID)
	for _, id := range deletable {
		delArgs = append(delArgs, id)
	}

	if _, err := s.db.ExecContext(
		ctx,
		`UPDATE messages SET deleted_at = CURRENT_TIMESTAMP(3) WHERE conversation_id = ? AND id IN (`+delPlaceholders+`)`,
		delArgs...,
	); err != nil {
		return nil, err
	}

	if s.broadcaster != nil {
		memberIDs, _ := s.MemberIDs(ctx, convID)
		if len(memberIDs) > 0 {
			s.broadcaster.BroadcastToUsers(memberIDs, "message.deleted", map[string]any{
				"conversation_id": convID,
				"message_ids":     deletable,
			})
		}
	}
	return deletable, nil
}

// ForwardMessages forwards one or more messages into one or more target conversations.
func (s *Service) ForwardMessages(ctx context.Context, userID uint64, messageIDs, targetConvIDs []uint64) ([]Message, error) {
	srcIDs := dedupeUints(messageIDs)
	destIDs := dedupeUints(targetConvIDs)
	if len(srcIDs) == 0 || len(destIDs) == 0 {
		return nil, ErrBadInput
	}

	for _, targetConvID := range destIDs {
		ok, _, err := s.membership(ctx, userID, targetConvID)
		if err != nil {
			return nil, err
		}
		if !ok {
			return nil, ErrForbidden
		}
	}

	placeholders := strings.Repeat("?,", len(srcIDs))
	placeholders = placeholders[:len(placeholders)-1]
	args := make([]any, 0, len(srcIDs))
	for _, id := range srcIDs {
		args = append(args, id)
	}

	type srcRow struct {
		ID           uint64
		ConvID       uint64
		Type         string
		Body         sql.NullString
		AttachmentID sql.NullInt64
	}
	rows, err := s.db.QueryContext(
		ctx,
		`SELECT id, conversation_id, type, body, attachment_id
		 FROM messages
		 WHERE deleted_at IS NULL AND id IN (`+placeholders+`)
		 ORDER BY id ASC`,
		args...,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	sources := make([]srcRow, 0, len(srcIDs))
	checkedConvs := make(map[uint64]bool)
	for rows.Next() {
		var r srcRow
		if err := rows.Scan(&r.ID, &r.ConvID, &r.Type, &r.Body, &r.AttachmentID); err != nil {
			return nil, err
		}
		sources = append(sources, r)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if len(sources) == 0 {
		return nil, ErrNotFound
	}

	for _, src := range sources {
		if !checkedConvs[src.ConvID] {
			ok, _, err := s.membership(ctx, userID, src.ConvID)
			if err != nil {
				return nil, err
			}
			if !ok {
				return nil, ErrForbidden
			}
			checkedConvs[src.ConvID] = true
		}
	}

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	createdIDs := make([]uint64, 0, len(sources)*len(destIDs))
	for _, targetConvID := range destIDs {
		var lastCreatedID uint64
		for _, src := range sources {
			var bodyPtr *string
			if src.Body.Valid {
				b := src.Body.String
				bodyPtr = &b
			}
			var attPtr *uint64
			if src.AttachmentID.Valid {
				a := uint64(src.AttachmentID.Int64)
				attPtr = &a
			}
			msgType := src.Type
			if msgType == "system" {
				msgType = "text"
			}
			res, err := tx.ExecContext(
				ctx,
				`INSERT INTO messages (conversation_id, sender_id, type, body, attachment_id, forwarded_from_id)
				 VALUES (?, ?, ?, ?, ?, ?)`,
				targetConvID, userID, msgType, bodyPtr, attPtr, src.ID,
			)
			if err != nil {
				return nil, err
			}
			newIDInt, _ := res.LastInsertId()
			newID := uint64(newIDInt)
			lastCreatedID = newID
			createdIDs = append(createdIDs, newID)
		}

		if lastCreatedID > 0 {
			if _, err := tx.ExecContext(
				ctx,
				`UPDATE conversations SET last_message_at = CURRENT_TIMESTAMP(3) WHERE id = ?`,
				targetConvID,
			); err != nil {
				return nil, err
			}
			if _, err := tx.ExecContext(
				ctx,
				`UPDATE conversation_members
				 SET last_read_message_id = GREATEST(last_read_message_id, ?)
				 WHERE conversation_id = ? AND user_id = ?`,
				lastCreatedID, targetConvID, userID,
			); err != nil {
				return nil, err
			}
		}
	}

	if err := tx.Commit(); err != nil {
		return nil, err
	}

	created := make([]Message, 0, len(createdIDs))
	membersCache := make(map[uint64][]uint64)
	for _, id := range createdIDs {
		msg, err := s.loadMessageByID(ctx, id)
		if err != nil {
			continue
		}
		created = append(created, msg)
		if s.broadcaster != nil {
			memberIDs, ok := membersCache[msg.ConversationID]
			if !ok {
				memberIDs, _ = s.MemberIDs(ctx, msg.ConversationID)
				membersCache[msg.ConversationID] = memberIDs
			}
			if len(memberIDs) > 0 {
				s.broadcaster.BroadcastToUsers(memberIDs, "message.created", msg)
			}
		}
	}

	return created, nil
}

func dedupeUints(in []uint64) []uint64 {
	seen := make(map[uint64]struct{}, len(in))
	out := make([]uint64, 0, len(in))
	for _, v := range in {
		if v == 0 {
			continue
		}
		if _, ok := seen[v]; !ok {
			seen[v] = struct{}{}
			out = append(out, v)
		}
	}
	return out
}

// MarkRead updates last_read_message_id and broadcasts a read receipt event.
func (s *Service) MarkRead(ctx context.Context, userID, convID, messageID uint64) error {
	ok, _, err := s.membership(ctx, userID, convID)
	if err != nil {
		return err
	}
	if !ok {
		return ErrForbidden
	}

	if messageID == 0 {
		_ = s.db.QueryRowContext(
			ctx,
			`SELECT COALESCE(MAX(id), 0) FROM messages WHERE conversation_id = ?`,
			convID,
		).Scan(&messageID)
	}

	_, err = s.db.ExecContext(
		ctx,
		`UPDATE conversation_members
		 SET last_read_message_id = GREATEST(last_read_message_id, ?)
		 WHERE conversation_id = ? AND user_id = ?`,
		messageID, convID, userID,
	)
	if err != nil {
		return err
	}

	if s.broadcaster != nil && messageID > 0 {
		memberIDs, _ := s.MemberIDs(ctx, convID)
		s.broadcaster.BroadcastToUsers(memberIDs, "message.read", map[string]any{
			"conversation_id": convID,
			"user_id":         userID,
			"message_id":      messageID,
		})
	}
	return nil
}

// IsMember checks if a user belongs to a conversation.
func (s *Service) IsMember(ctx context.Context, userID, convID uint64) (bool, error) {
	ok, _, err := s.membership(ctx, userID, convID)
	return ok, err
}

// MemberIDs returns all user IDs in a conversation.
func (s *Service) MemberIDs(ctx context.Context, convID uint64) ([]uint64, error) {
	rows, err := s.db.QueryContext(ctx, "SELECT user_id FROM conversation_members WHERE conversation_id = ?", convID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	ids := make([]uint64, 0)
	for rows.Next() {
		var id uint64
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}

// ResolveUserByUsername finds a user ID by exact username.
func (s *Service) ResolveUserByUsername(ctx context.Context, username string) (uint64, error) {
	var id uint64
	err := s.db.QueryRowContext(
		ctx,
		"SELECT id FROM users WHERE username = ?",
		strings.ToLower(strings.TrimSpace(username)),
	).Scan(&id)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, ErrNotFound
	}
	return id, err
}

func (s *Service) membership(ctx context.Context, userID, convID uint64) (bool, string, error) {
	var role string
	err := s.db.QueryRowContext(
		ctx,
		`SELECT role FROM conversation_members WHERE conversation_id = ? AND user_id = ?`,
		convID, userID,
	).Scan(&role)
	if errors.Is(err, sql.ErrNoRows) {
		return false, "", nil
	}
	if err != nil {
		return false, "", err
	}
	return true, role, nil
}

func (s *Service) loadMembers(ctx context.Context, convID uint64) ([]Member, error) {
	const q = `
		SELECT cm.user_id, u.username, u.display_name, u.avatar_url, cm.role,
		       cm.last_read_message_id, cm.joined_at, u.last_seen_at
		FROM conversation_members cm
		JOIN users u ON u.id = cm.user_id
		WHERE cm.conversation_id = ?
		ORDER BY cm.role ASC, u.display_name ASC`
	rows, err := s.db.QueryContext(ctx, q, convID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	members := make([]Member, 0)
	for rows.Next() {
		var m Member
		if err := rows.Scan(
			&m.UserID, &m.Username, &m.DisplayName, &m.AvatarURL,
			&m.Role, &m.LastReadMessageID, &m.JoinedAt, &m.LastSeenAt,
		); err != nil {
			return nil, err
		}
		if s.broadcaster != nil {
			m.Online = s.broadcaster.IsOnline(m.UserID)
		}
		members = append(members, m)
	}
	return members, rows.Err()
}

func (s *Service) loadLastMessage(ctx context.Context, convID uint64) (*Message, error) {
	const q = `
		SELECT m.id, m.conversation_id, m.sender_id, u.username, u.display_name,
		       m.client_msg_id, m.type, m.body, m.reply_to_id, m.forwarded_from_id, m.created_at, m.edited_at,
		       a.id, a.uploader_id, a.file_name, a.mime_type, a.size_bytes, a.sha256, a.created_at
		FROM messages m
		JOIN users u ON u.id = m.sender_id
		LEFT JOIN attachments a ON a.id = m.attachment_id
		WHERE m.conversation_id = ? AND m.deleted_at IS NULL
		ORDER BY m.id DESC
		LIMIT 1`
	rows, err := s.db.QueryContext(ctx, q, convID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	if !rows.Next() {
		return nil, rows.Err()
	}
	msg, err := scanMessageRow(rows)
	if err != nil {
		return nil, err
	}
	return &msg, nil
}

func (s *Service) loadMessageByID(ctx context.Context, msgID uint64) (Message, error) {
	const q = `
		SELECT m.id, m.conversation_id, m.sender_id, u.username, u.display_name,
		       m.client_msg_id, m.type, m.body, m.reply_to_id, m.forwarded_from_id, m.created_at, m.edited_at,
		       a.id, a.uploader_id, a.file_name, a.mime_type, a.size_bytes, a.sha256, a.created_at
		FROM messages m
		JOIN users u ON u.id = m.sender_id
		LEFT JOIN attachments a ON a.id = m.attachment_id
		WHERE m.id = ?`
	rows, err := s.db.QueryContext(ctx, q, msgID)
	if err != nil {
		return Message{}, err
	}
	defer rows.Close()
	if !rows.Next() {
		return Message{}, ErrNotFound
	}
	return scanMessageRow(rows)
}

type rowScanner interface {
	Scan(dest ...any) error
}

func scanMessageRow(r rowScanner) (Message, error) {
	var m Message
	var attID, attUploaderID, attSize sql.NullInt64
	var attName, attMime, attSHA sql.NullString
	var attCreated sql.NullTime

	if err := r.Scan(
		&m.ID, &m.ConversationID, &m.SenderID, &m.SenderUsername, &m.SenderName,
		&m.ClientMsgID, &m.Type, &m.Body, &m.ReplyToID, &m.ForwardedFromID, &m.CreatedAt, &m.EditedAt,
		&attID, &attUploaderID, &attName, &attMime, &attSize, &attSHA, &attCreated,
	); err != nil {
		return Message{}, err
	}

	if attID.Valid {
		m.Attachment = &Attachment{
			ID:          uint64(attID.Int64),
			UploaderID:  uint64(attUploaderID.Int64),
			FileName:    attName.String,
			MimeType:    attMime.String,
			SizeBytes:   uint64(attSize.Int64),
			SHA256:      attSHA.String,
			DownloadURL: fmt.Sprintf("/v1/documents/%d", attID.Int64),
			CreatedAt:   attCreated.Time,
		}
	}
	return m, nil
}
