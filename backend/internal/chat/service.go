package chat

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/go-sql-driver/mysql"
)

const MessageActionWindow = 10 * time.Minute

var (
	ErrForbidden     = errors.New("not a member of this conversation")
	ErrNotAdmin      = errors.New("admin privileges required")
	ErrNotFound      = errors.New("resource not found")
	ErrBadInput      = errors.New("invalid input")
	ErrWindowExpired = errors.New("messages can only be edited or deleted within 10 minutes of sending")
)

func withinActionWindow(createdAt, now time.Time) bool {
	if createdAt.IsZero() {
		return false
	}
	return now.Sub(createdAt) <= MessageActionWindow
}

// Broadcaster delivers real-time events to conversation members.
type Broadcaster interface {
	BroadcastToUsers(userIDs []uint64, eventType string, payload any)
	IsOnline(userID uint64) bool
}

// WebhookDispatcher emits asynchronous webhook notifications.
type WebhookDispatcher interface {
	Dispatch(ctx context.Context, userIDs []uint64, eventType string, payload any)
}

// PushDispatcher emits asynchronous mobile push notifications.
type PushDispatcher interface {
	DispatchData(ctx context.Context, userIDs []uint64, data map[string]string)
}

// Service implements 1-to-1 and group chat business logic over MySQL.
type Service struct {
	db          *sql.DB
	broadcaster Broadcaster
	webhooks    WebhookDispatcher
	push        PushDispatcher
}

// NewService constructs a chat Service.
func NewService(database *sql.DB, broadcaster Broadcaster, webhooks WebhookDispatcher) *Service {
	return &Service{
		db:          database,
		broadcaster: broadcaster,
		webhooks:    webhooks,
	}
}

// SetPushDispatcher wires an optional mobile push notification dispatcher.
func (s *Service) SetPushDispatcher(p PushDispatcher) {
	s.push = p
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

// CreateBroadcast creates a broadcast list owned by creatorID whose messages fan out 1-to-1 to recipients.
func (s *Service) CreateBroadcast(ctx context.Context, creatorID uint64, title string, recipientIDs []uint64) (Conversation, error) {
	title = strings.TrimSpace(title)
	if title == "" {
		return Conversation{}, ErrBadInput
	}

	uniqueRecipients := make(map[uint64]struct{})
	for _, id := range recipientIDs {
		if id > 0 && id != creatorID {
			uniqueRecipients[id] = struct{}{}
		}
	}

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return Conversation{}, err
	}
	defer tx.Rollback()

	res, err := tx.ExecContext(
		ctx,
		`INSERT INTO conversations (type, title, only_admins_post, created_by) VALUES ('broadcast', ?, 1, ?)`,
		title, creatorID,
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

	for recipientID := range uniqueRecipients {
		if _, err := tx.ExecContext(
			ctx,
			`INSERT IGNORE INTO conversation_members (conversation_id, user_id, role) VALUES (?, ?, 'member')`,
			convID, recipientID,
		); err != nil {
			return Conversation{}, err
		}
	}

	if err := tx.Commit(); err != nil {
		return Conversation{}, err
	}

	return s.GetConversation(ctx, creatorID, convID)
}

// ListConversations returns all visible conversations for a user ordered by pin state then recent activity.
func (s *Service) ListConversations(ctx context.Context, userID uint64) ([]Conversation, error) {
	const q = `
		SELECT c.id, c.type, c.title, c.description, c.avatar_url, c.only_admins_post,
		       (cm.pinned_at IS NOT NULL) AS is_pinned, cm.pinned_at,
		       c.created_by, c.last_message_at, c.created_at,
		       (SELECT COUNT(*) FROM messages m
		        WHERE m.conversation_id = c.id
		          AND m.deleted_at IS NULL
		          AND m.id > GREATEST(cm.last_read_message_id, cm.cleared_before_message_id)
		          AND m.sender_id != ?) AS unread_count,
		       cm.cleared_before_message_id
		FROM conversations c
		JOIN conversation_members cm ON cm.conversation_id = c.id AND cm.user_id = ?
		WHERE cm.hidden_at IS NULL
		  AND (c.type != 'broadcast' OR c.created_by = ?)
		ORDER BY (cm.pinned_at IS NOT NULL) DESC, cm.pinned_at DESC, COALESCE(c.last_message_at, c.created_at) DESC, c.id DESC`

	rows, err := s.db.QueryContext(ctx, q, userID, userID, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	type convRow struct {
		conv          Conversation
		clearedBefore uint64
	}
	items := make([]convRow, 0)
	for rows.Next() {
		var item convRow
		if err := rows.Scan(
			&item.conv.ID, &item.conv.Type, &item.conv.Title, &item.conv.Description,
			&item.conv.AvatarURL, &item.conv.OnlyAdminsPost, &item.conv.IsPinned, &item.conv.PinnedAt,
			&item.conv.CreatedBy, &item.conv.LastMessageAt, &item.conv.CreatedAt, &item.conv.UnreadCount,
			&item.clearedBefore,
		); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	convs := make([]Conversation, 0, len(items))
	for i := range items {
		members, err := s.loadMembers(ctx, items[i].conv.ID)
		if err != nil {
			return nil, err
		}
		items[i].conv.Members = members

		lastMsg, err := s.loadLastMessageAfter(ctx, items[i].conv.ID, items[i].clearedBefore)
		if err != nil {
			return nil, err
		}
		items[i].conv.LastMessage = lastMsg
		convs = append(convs, items[i].conv)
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
	var clearedBefore uint64
	const q = `
		SELECT c.id, c.type, c.title, c.description, c.avatar_url, c.only_admins_post,
		       (cm.pinned_at IS NOT NULL) AS is_pinned, cm.pinned_at,
		       c.created_by, c.last_message_at, c.created_at,
		       (SELECT COUNT(*) FROM messages m
		        WHERE m.conversation_id = c.id
		          AND m.deleted_at IS NULL
		          AND m.id > GREATEST(cm.last_read_message_id, cm.cleared_before_message_id)
		          AND m.sender_id != ?) AS unread_count,
		       cm.cleared_before_message_id
		FROM conversations c
		JOIN conversation_members cm ON cm.conversation_id = c.id AND cm.user_id = ?
		WHERE c.id = ?`
	err := s.db.QueryRowContext(ctx, q, userID, userID, convID).Scan(
		&c.ID, &c.Type, &c.Title, &c.Description, &c.AvatarURL, &c.OnlyAdminsPost,
		&c.IsPinned, &c.PinnedAt, &c.CreatedBy, &c.LastMessageAt, &c.CreatedAt, &c.UnreadCount,
		&clearedBefore,
	)
	if errors.Is(err, sql.ErrNoRows) {
		return Conversation{}, ErrNotFound
	}
	if err != nil {
		return Conversation{}, err
	}
	if c.Type == "broadcast" && c.CreatedBy != userID {
		return Conversation{}, ErrForbidden
	}

	c.Members, err = s.loadMembers(ctx, convID)
	if err != nil {
		return Conversation{}, err
	}
	c.LastMessage, err = s.loadLastMessageAfter(ctx, convID, clearedBefore)
	if err != nil {
		return Conversation{}, err
	}
	return c, nil
}

// UpdateGroupSettings updates group or broadcast title, description, icon, or posting policy (admin only).
func (s *Service) UpdateGroupSettings(
	ctx context.Context,
	actorID, convID uint64,
	title, description, avatarURL *string,
	onlyAdminsPost *bool,
) (Conversation, error) {
	isMember, role, err := s.membership(ctx, actorID, convID)
	if err != nil {
		return Conversation{}, err
	}
	if !isMember {
		return Conversation{}, ErrForbidden
	}
	if role != "admin" {
		return Conversation{}, ErrNotAdmin
	}

	var convType string
	var curTitle, curDesc, curAvatar sql.NullString
	var curOnlyAdmins bool
	err = s.db.QueryRowContext(
		ctx,
		`SELECT type, title, description, avatar_url, only_admins_post FROM conversations WHERE id = ?`,
		convID,
	).Scan(&convType, &curTitle, &curDesc, &curAvatar, &curOnlyAdmins)
	if errors.Is(err, sql.ErrNoRows) {
		return Conversation{}, ErrNotFound
	}
	if err != nil {
		return Conversation{}, err
	}
	if convType != "group" && convType != "broadcast" {
		return Conversation{}, ErrBadInput
	}

	nextTitle := curTitle.String
	if title != nil {
		t := strings.TrimSpace(*title)
		if t == "" {
			return Conversation{}, ErrBadInput
		}
		nextTitle = t
	}
	var nextDescPtr *string
	if description != nil {
		d := strings.TrimSpace(*description)
		if d != "" {
			nextDescPtr = &d
		}
	} else if curDesc.Valid && curDesc.String != "" {
		d := curDesc.String
		nextDescPtr = &d
	}

	var nextAvatarPtr *string
	if avatarURL != nil {
		a := strings.TrimSpace(*avatarURL)
		if a != "" {
			nextAvatarPtr = &a
		}
	} else if curAvatar.Valid && curAvatar.String != "" {
		a := curAvatar.String
		nextAvatarPtr = &a
	}

	nextOnlyAdmins := curOnlyAdmins
	if onlyAdminsPost != nil && convType == "group" {
		nextOnlyAdmins = *onlyAdminsPost
	}

	if _, err := s.db.ExecContext(
		ctx,
		`UPDATE conversations SET title = ?, description = ?, avatar_url = ?, only_admins_post = ? WHERE id = ?`,
		nextTitle, nextDescPtr, nextAvatarPtr, nextOnlyAdmins, convID,
	); err != nil {
		return Conversation{}, err
	}

	conv, err := s.GetConversation(ctx, actorID, convID)
	if err != nil {
		return Conversation{}, err
	}
	s.broadcastConversationUpdated(ctx, convID, conv)
	return conv, nil
}

// UpdateGroupMemberRole promotes or demotes a group member's role ('admin' | 'member').
func (s *Service) UpdateGroupMemberRole(ctx context.Context, actorID, convID, targetUserID uint64, nextRole string) (Conversation, error) {
	if nextRole != "admin" && nextRole != "member" {
		return Conversation{}, ErrBadInput
	}
	isMember, actorRole, err := s.membership(ctx, actorID, convID)
	if err != nil {
		return Conversation{}, err
	}
	if !isMember {
		return Conversation{}, ErrForbidden
	}
	if actorRole != "admin" {
		return Conversation{}, ErrNotAdmin
	}

	var convType string
	if err := s.db.QueryRowContext(ctx, "SELECT type FROM conversations WHERE id = ?", convID).Scan(&convType); err != nil {
		return Conversation{}, ErrNotFound
	}
	if convType != "group" {
		return Conversation{}, ErrBadInput
	}

	targetOK, curTargetRole, err := s.membership(ctx, targetUserID, convID)
	if err != nil {
		return Conversation{}, err
	}
	if !targetOK {
		return Conversation{}, ErrNotFound
	}

	if curTargetRole == "admin" && nextRole == "member" {
		var adminCount int
		if err := s.db.QueryRowContext(
			ctx,
			`SELECT COUNT(*) FROM conversation_members WHERE conversation_id = ? AND role = 'admin'`,
			convID,
		).Scan(&adminCount); err != nil {
			return Conversation{}, err
		}
		if adminCount <= 1 {
			return Conversation{}, ErrBadInput
		}
	}

	if _, err := s.db.ExecContext(
		ctx,
		`UPDATE conversation_members SET role = ? WHERE conversation_id = ? AND user_id = ?`,
		nextRole, convID, targetUserID,
	); err != nil {
		return Conversation{}, err
	}

	conv, err := s.GetConversation(ctx, actorID, convID)
	if err != nil {
		return Conversation{}, err
	}
	s.broadcastConversationUpdated(ctx, convID, conv)
	return conv, nil
}

// PinConversation sets or clears the caller's pin status on a conversation.
func (s *Service) PinConversation(ctx context.Context, userID, convID uint64, pinned bool) error {
	ok, _, err := s.membership(ctx, userID, convID)
	if err != nil {
		return err
	}
	if !ok {
		return ErrForbidden
	}
	if pinned {
		_, err = s.db.ExecContext(
			ctx,
			`UPDATE conversation_members SET pinned_at = CURRENT_TIMESTAMP(3), hidden_at = NULL WHERE conversation_id = ? AND user_id = ?`,
			convID, userID,
		)
	} else {
		_, err = s.db.ExecContext(
			ctx,
			`UPDATE conversation_members SET pinned_at = NULL WHERE conversation_id = ? AND user_id = ?`,
			convID, userID,
		)
	}
	return err
}

// DeleteConversationForUser hides and clears a chat for the caller (or deletes an owned broadcast list).
func (s *Service) DeleteConversationForUser(ctx context.Context, userID, convID uint64) error {
	ok, _, err := s.membership(ctx, userID, convID)
	if err != nil {
		return err
	}
	if !ok {
		return ErrForbidden
	}

	var convType string
	var createdBy uint64
	if err := s.db.QueryRowContext(ctx, `SELECT type, created_by FROM conversations WHERE id = ?`, convID).Scan(&convType, &createdBy); err != nil {
		return ErrNotFound
	}
	if convType == "broadcast" && createdBy == userID {
		_, err := s.db.ExecContext(ctx, `DELETE FROM conversations WHERE id = ?`, convID)
		return err
	}

	var maxMsgID uint64
	_ = s.db.QueryRowContext(ctx, `SELECT COALESCE(MAX(id), 0) FROM messages WHERE conversation_id = ?`, convID).Scan(&maxMsgID)

	_, err = s.db.ExecContext(
		ctx,
		`UPDATE conversation_members
		 SET hidden_at = CURRENT_TIMESTAMP(3),
		     pinned_at = NULL,
		     cleared_before_message_id = GREATEST(cleared_before_message_id, ?),
		     last_read_message_id = GREATEST(last_read_message_id, ?)
		 WHERE conversation_id = ? AND user_id = ?`,
		maxMsgID, maxMsgID, convID, userID,
	)
	return err
}

func (s *Service) broadcastConversationUpdated(ctx context.Context, convID uint64, conv Conversation) {
	if s.broadcaster == nil {
		return
	}
	if conv.Type == "broadcast" {
		s.broadcaster.BroadcastToUsers([]uint64{conv.CreatedBy}, "conversation.updated", conv)
		return
	}
	memberIDs, _ := s.MemberIDs(ctx, convID)
	if len(memberIDs) > 0 {
		s.broadcaster.BroadcastToUsers(memberIDs, "conversation.updated", conv)
	}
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
	if convType != "group" && convType != "broadcast" {
		return ErrBadInput
	}

	_, err = s.db.ExecContext(
		ctx,
		`INSERT IGNORE INTO conversation_members (conversation_id, user_id, role) VALUES (?, ?, 'member')`,
		convID, targetUserID,
	)
	if err == nil && (convType == "group" || convType == "broadcast") {
		if conv, gErr := s.GetConversation(ctx, actorID, convID); gErr == nil {
			s.broadcastConversationUpdated(ctx, convID, conv)
		}
	}
	return err
}

// RemoveGroupMember removes a member from a group or broadcast list (admin or self-leave).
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
	if convType != "group" && convType != "broadcast" {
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
	if convType == "group" || convType == "broadcast" {
		if conv, gErr := s.GetConversation(ctx, actorID, convID); gErr == nil {
			s.broadcastConversationUpdated(ctx, convID, conv)
			if s.broadcaster != nil && convType == "group" && targetUserID != actorID {
				s.broadcaster.BroadcastToUsers([]uint64{targetUserID}, "conversation.removed", map[string]any{"conversation_id": convID})
			}
		}
	}
	return nil
}

// CanPost verifies that senderID is allowed to post in convID, returning convType on success.
func (s *Service) CanPost(ctx context.Context, senderID, convID uint64) (string, error) {
	ok, role, err := s.membership(ctx, senderID, convID)
	if err != nil {
		return "", err
	}
	if !ok {
		return "", ErrForbidden
	}

	var convType string
	var onlyAdminsPost bool
	var createdBy uint64
	if err := s.db.QueryRowContext(
		ctx,
		`SELECT type, only_admins_post, created_by FROM conversations WHERE id = ?`,
		convID,
	).Scan(&convType, &onlyAdminsPost, &createdBy); err != nil {
		return "", ErrNotFound
	}
	if convType == "broadcast" && createdBy != senderID {
		return "", ErrForbidden
	}
	if convType == "group" && onlyAdminsPost && role != "admin" {
		return "", ErrNotAdmin
	}
	return convType, nil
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
	convType, err := s.CanPost(ctx, in.SenderID, in.ConversationID)
	if err != nil {
		return Message{}, err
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
	case "text", "document", "image", "audio", "system":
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
		if in.Type == "" {
			if strings.HasPrefix(mime, "image/") {
				msgType = "image"
			} else if strings.HasPrefix(mime, "audio/") {
				msgType = "audio"
			}
		}
	}

	if in.ReplyToID != nil && *in.ReplyToID > 0 {
		var replyConvID uint64
		err := s.db.QueryRowContext(
			ctx,
			`SELECT conversation_id FROM messages WHERE id = ? AND deleted_at IS NULL`,
			*in.ReplyToID,
		).Scan(&replyConvID)
		if err != nil || replyConvID != in.ConversationID {
			in.ReplyToID = nil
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

	if _, err := tx.ExecContext(
		ctx,
		`UPDATE conversation_members
		 SET hidden_at = NULL
		 WHERE conversation_id = ?`,
		in.ConversationID,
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

	if convType == "broadcast" {
		if s.broadcaster != nil {
			s.broadcaster.BroadcastToUsers([]uint64{in.SenderID}, "message.created", msg)
		}
		memberIDs, _ := s.MemberIDs(ctx, in.ConversationID)
		for _, rid := range memberIDs {
			if rid == in.SenderID {
				continue
			}
			dm, dmErr := s.CreateOrGetDirect(ctx, in.SenderID, rid)
			if dmErr == nil {
				_, _ = s.SendMessage(ctx, SendMessageInput{
					ConversationID: dm.ID,
					SenderID:       in.SenderID,
					Type:           msgType,
					Body:           body,
					AttachmentID:   in.AttachmentID,
				})
			}
		}
		return msg, nil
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
	if s.push != nil && len(memberIDs) > 0 {
		s.dispatchMessagePush(ctx, convType, memberIDs, msg)
	}

	return msg, nil
}

func (s *Service) dispatchMessagePush(ctx context.Context, convType string, memberIDs []uint64, msg Message) {
	recipients := make([]uint64, 0, len(memberIDs))
	for _, uid := range memberIDs {
		if uid != msg.SenderID {
			recipients = append(recipients, uid)
		}
	}
	if len(recipients) == 0 {
		return
	}

	convTitle := ""
	if convType == "group" {
		_ = s.db.QueryRowContext(
			ctx,
			`SELECT COALESCE(title, '') FROM conversations WHERE id = ?`,
			msg.ConversationID,
		).Scan(&convTitle)
	}

	previewBody := ""
	if msg.Body != nil {
		previewBody = strings.TrimSpace(*msg.Body)
	}
	if previewBody == "" {
		switch msg.Type {
		case "audio":
			previewBody = "Voice note"
		case "image":
			previewBody = "Photo"
		default:
			if msg.Attachment != nil && msg.Attachment.FileName != "" {
				previewBody = msg.Attachment.FileName
			} else {
				previewBody = "New message"
			}
		}
	}
	if runes := []rune(previewBody); len(runes) > 220 {
		previewBody = string(runes[:217]) + "..."
	}

	senderName := strings.TrimSpace(msg.SenderName)
	if senderName == "" {
		senderName = strings.TrimSpace(msg.SenderUsername)
	}
	if senderName == "" {
		senderName = "Funtime"
	}

	s.push.DispatchData(ctx, recipients, map[string]string{
		"message_id":         strconv.FormatUint(msg.ID, 10),
		"conversation_id":    strconv.FormatUint(msg.ConversationID, 10),
		"conversation_title": convTitle,
		"sender_id":          strconv.FormatUint(msg.SenderID, 10),
		"sender_username":    msg.SenderUsername,
		"sender_name":        senderName,
		"type":               msg.Type,
		"body":               previewBody,
	})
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

	var clearedBefore uint64
	_ = s.db.QueryRowContext(
		ctx,
		`SELECT cleared_before_message_id FROM conversation_members WHERE conversation_id = ? AND user_id = ?`,
		convID, userID,
	).Scan(&clearedBefore)

	query := `
		SELECT m.id, m.conversation_id, m.sender_id, u.username, u.display_name,
		       m.client_msg_id, m.type, m.body, m.reply_to_id, m.forwarded_from_id, m.created_at, m.edited_at,
		       a.id, a.uploader_id, a.file_name, a.mime_type, a.size_bytes, a.sha256, a.created_at
		FROM messages m
		JOIN users u ON u.id = m.sender_id
		LEFT JOIN attachments a ON a.id = m.attachment_id
		WHERE m.conversation_id = ? AND m.deleted_at IS NULL AND m.id > ?`

	args := []any{convID, clearedBefore}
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
	s.hydrateReplyPreviews(ctx, msgs)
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

	var clearedBefore uint64
	_ = s.db.QueryRowContext(
		ctx,
		`SELECT cleared_before_message_id FROM conversation_members WHERE conversation_id = ? AND user_id = ?`,
		convID, userID,
	).Scan(&clearedBefore)

	like := "%" + q + "%"
	const sqlQuery = `
		SELECT m.id, m.conversation_id, m.sender_id, u.username, u.display_name,
		       m.client_msg_id, m.type, m.body, m.reply_to_id, m.forwarded_from_id, m.created_at, m.edited_at,
		       a.id, a.uploader_id, a.file_name, a.mime_type, a.size_bytes, a.sha256, a.created_at
		FROM messages m
		JOIN users u ON u.id = m.sender_id
		LEFT JOIN attachments a ON a.id = m.attachment_id
		WHERE m.conversation_id = ? AND m.deleted_at IS NULL AND m.id > ?
		  AND (m.body LIKE ? OR a.file_name LIKE ?)
		ORDER BY m.id DESC
		LIMIT 50`

	rows, err := s.db.QueryContext(ctx, sqlQuery, convID, clearedBefore, like, like)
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

// EditMessage edits the body of a message sent by userID within 10 minutes and broadcasts message.updated.
func (s *Service) EditMessage(ctx context.Context, userID, msgID uint64, newBody string) (Message, error) {
	var convID, senderID uint64
	var msgType string
	var createdAt time.Time
	var deletedAt sql.NullTime

	err := s.db.QueryRowContext(
		ctx,
		`SELECT conversation_id, sender_id, type, created_at, deleted_at FROM messages WHERE id = ?`,
		msgID,
	).Scan(&convID, &senderID, &msgType, &createdAt, &deletedAt)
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
	if !withinActionWindow(createdAt, time.Now()) {
		return Message{}, ErrWindowExpired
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
		`SELECT id, sender_id, created_at FROM messages WHERE conversation_id = ? AND deleted_at IS NULL AND id IN (`+placeholders+`)`,
		selectArgs...,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	now := time.Now()
	deletable := make([]uint64, 0, len(uniqueIDs))
	expiredMatched := false
	for rows.Next() {
		var id, senderID uint64
		var createdAt time.Time
		if err := rows.Scan(&id, &senderID, &createdAt); err != nil {
			return nil, err
		}
		if senderID == userID || role == "admin" {
			if withinActionWindow(createdAt, now) {
				deletable = append(deletable, id)
			} else {
				expiredMatched = true
			}
		}
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if len(deletable) == 0 {
		if expiredMatched {
			return nil, ErrWindowExpired
		}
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
	return s.ResolveUserByIdentifier(ctx, username)
}

// ResolveUserByIdentifier finds a user ID by exact username (ignoring @) or normalized mobile number.
func (s *Service) ResolveUserByIdentifier(ctx context.Context, identifier string) (uint64, error) {
	raw := strings.TrimSpace(identifier)
	if raw == "" {
		return 0, ErrBadInput
	}
	uname := strings.ToLower(strings.TrimPrefix(raw, "@"))
	mob := strings.NewReplacer(" ", "", "-", "", "(", "", ")", "", ".", "").Replace(raw)
	if mob != "" && !strings.HasPrefix(mob, "+") && len(mob) < 7 {
		mob = ""
	}
	var id uint64
	err := s.db.QueryRowContext(
		ctx,
		"SELECT id FROM users WHERE username = ? OR (? != '' AND mobile = ?) LIMIT 1",
		uname, mob, mob,
	).Scan(&id)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, ErrNotFound
	}
	return id, err
}

// ResolveConversationTarget resolves a conversation ID directly or via recipient user/username/mobile.
func (s *Service) ResolveConversationTarget(
	ctx context.Context,
	actorID uint64,
	allowNewDirect bool,
	convID uint64,
	recipientUserID uint64,
	targets ...string,
) (uint64, error) {
	if convID > 0 {
		return convID, nil
	}
	peerID := recipientUserID
	if peerID == 0 {
		for _, t := range targets {
			if strings.TrimSpace(t) != "" {
				resolved, err := s.ResolveUserByIdentifier(ctx, t)
				if err != nil {
					return 0, err
				}
				peerID = resolved
				break
			}
		}
	}
	if peerID == 0 {
		return 0, ErrBadInput
	}
	if !allowNewDirect {
		key := DirectKey(actorID, peerID)
		var existingID uint64
		err := s.db.QueryRowContext(ctx, "SELECT id FROM conversations WHERE direct_key = ?", key).Scan(&existingID)
		if errors.Is(err, sql.ErrNoRows) {
			return 0, fmt.Errorf("%w: only existing chats allowed for this account", ErrForbidden)
		}
		if err != nil {
			return 0, err
		}
		return existingID, nil
	}
	conv, err := s.CreateOrGetDirect(ctx, actorID, peerID)
	if err != nil {
		return 0, err
	}
	return conv.ID, nil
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

func (s *Service) loadLastMessageAfter(ctx context.Context, convID, minMsgID uint64) (*Message, error) {
	const q = `
		SELECT m.id, m.conversation_id, m.sender_id, u.username, u.display_name,
		       m.client_msg_id, m.type, m.body, m.reply_to_id, m.forwarded_from_id, m.created_at, m.edited_at,
		       a.id, a.uploader_id, a.file_name, a.mime_type, a.size_bytes, a.sha256, a.created_at
		FROM messages m
		JOIN users u ON u.id = m.sender_id
		LEFT JOIN attachments a ON a.id = m.attachment_id
		WHERE m.conversation_id = ? AND m.deleted_at IS NULL AND m.id > ?
		ORDER BY m.id DESC
		LIMIT 1`
	rows, err := s.db.QueryContext(ctx, q, convID, minMsgID)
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
	slice := []Message{msg}
	s.hydrateReplyPreviews(ctx, slice)
	return &slice[0], nil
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
	msg, err := scanMessageRow(rows)
	if err != nil {
		return Message{}, err
	}
	slice := []Message{msg}
	s.hydrateReplyPreviews(ctx, slice)
	return slice[0], nil
}

func (s *Service) hydrateReplyPreviews(ctx context.Context, msgs []Message) {
	if s.db == nil || len(msgs) == 0 {
		return
	}
	idSet := make(map[uint64]struct{})
	ids := make([]uint64, 0)
	for _, m := range msgs {
		if m.ReplyToID != nil && *m.ReplyToID > 0 {
			if _, ok := idSet[*m.ReplyToID]; !ok {
				idSet[*m.ReplyToID] = struct{}{}
				ids = append(ids, *m.ReplyToID)
			}
		}
	}
	if len(ids) == 0 {
		return
	}

	placeholders := strings.Repeat("?,", len(ids))
	placeholders = placeholders[:len(placeholders)-1]
	args := make([]any, 0, len(ids))
	for _, id := range ids {
		args = append(args, id)
	}

	q := fmt.Sprintf(`
		SELECT m.id, m.sender_id, u.display_name, m.type, m.body, a.file_name
		FROM messages m
		JOIN users u ON u.id = m.sender_id
		LEFT JOIN attachments a ON a.id = m.attachment_id
		WHERE m.id IN (%s)`, placeholders)

	rows, err := s.db.QueryContext(ctx, q, args...)
	if err != nil {
		return
	}
	defer rows.Close()

	previews := make(map[uint64]ReplyPreview, len(ids))
	for rows.Next() {
		var rp ReplyPreview
		var attName sql.NullString
		if err := rows.Scan(&rp.ID, &rp.SenderID, &rp.SenderName, &rp.Type, &rp.Body, &attName); err == nil {
			if attName.Valid {
				rp.AttachmentName = &attName.String
			}
			previews[rp.ID] = rp
		}
	}

	for i := range msgs {
		if msgs[i].ReplyToID != nil {
			if rp, ok := previews[*msgs[i].ReplyToID]; ok {
				copyRP := rp
				msgs[i].ReplyTo = &copyRP
			}
		}
	}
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
