package chat

import "time"

// Member represents a participant in a 1-to-1 or group conversation.
type Member struct {
	UserID            uint64     `json:"user_id"`
	Username          string     `json:"username"`
	DisplayName       string     `json:"display_name"`
	AvatarURL         *string    `json:"avatar_url,omitempty"`
	Role              string     `json:"role"`
	LastReadMessageID uint64     `json:"last_read_message_id"`
	Online            bool       `json:"online"`
	JoinedAt          time.Time  `json:"joined_at"`
	LastSeenAt        *time.Time `json:"last_seen_at,omitempty"`
}

// Attachment represents a shared document or image linked to a message.
type Attachment struct {
	ID          uint64    `json:"id"`
	UploaderID  uint64    `json:"uploader_id"`
	FileName    string    `json:"file_name"`
	MimeType    string    `json:"mime_type"`
	SizeBytes   uint64    `json:"size_bytes"`
	SHA256      string    `json:"sha256"`
	DownloadURL string    `json:"download_url"`
	CreatedAt   time.Time `json:"created_at"`
}

// ReplyPreview summarizes the parent message referenced by reply_to_id.
type ReplyPreview struct {
	ID             uint64  `json:"id"`
	SenderID       uint64  `json:"sender_id"`
	SenderName     string  `json:"sender_name"`
	Type           string  `json:"type"`
	Body           *string `json:"body,omitempty"`
	AttachmentName *string `json:"attachment_name,omitempty"`
}

// Message represents a chat message in a conversation.
type Message struct {
	ID              uint64        `json:"id"`
	ConversationID  uint64        `json:"conversation_id"`
	SenderID        uint64        `json:"sender_id"`
	SenderUsername  string        `json:"sender_username"`
	SenderName      string        `json:"sender_name"`
	ClientMsgID     *string       `json:"client_msg_id,omitempty"`
	Type            string        `json:"type"`
	Body            *string       `json:"body,omitempty"`
	Attachment      *Attachment   `json:"attachment,omitempty"`
	ReplyToID       *uint64       `json:"reply_to_id,omitempty"`
	ReplyTo         *ReplyPreview `json:"reply_to,omitempty"`
	ForwardedFromID *uint64       `json:"forwarded_from_id,omitempty"`
	CreatedAt       time.Time     `json:"created_at"`
	EditedAt        *time.Time    `json:"edited_at,omitempty"`
}

// Conversation represents a 1-to-1, group, or broadcast chat thread.
type Conversation struct {
	ID             uint64     `json:"id"`
	Type           string     `json:"type"`
	Title          *string    `json:"title,omitempty"`
	Description    *string    `json:"description,omitempty"`
	AvatarURL      *string    `json:"avatar_url,omitempty"`
	OnlyAdminsPost bool       `json:"only_admins_post"`
	IsPinned       bool       `json:"is_pinned"`
	PinnedAt       *time.Time `json:"pinned_at,omitempty"`
	CreatedBy      uint64     `json:"created_by"`
	LastMessageAt  *time.Time `json:"last_message_at,omitempty"`
	CreatedAt      time.Time  `json:"created_at"`
	UnreadCount    int        `json:"unread_count"`
	LastMessage    *Message   `json:"last_message,omitempty"`
	Members        []Member   `json:"members"`
}
