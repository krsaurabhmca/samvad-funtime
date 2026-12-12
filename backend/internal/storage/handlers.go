package storage

import (
	"database/sql"
	"errors"
	"fmt"
	"mime"
	"net/http"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"funtime/backend/internal/auth"
	"funtime/backend/internal/chat"
	"funtime/backend/internal/httpx"
)

// Handlers serves document upload, download, and per-conversation Files Vault endpoints.
type Handlers struct {
	db             *sql.DB
	store          Store
	chatSvc        *chat.Service
	maxUploadBytes int64
}

// NewHandlers constructs document storage HTTP handlers.
func NewHandlers(database *sql.DB, store Store, chatSvc *chat.Service, maxUploadBytes int64) *Handlers {
	return &Handlers{
		db:             database,
		store:          store,
		chatSvc:        chatSvc,
		maxUploadBytes: maxUploadBytes,
	}
}

func (h *Handlers) saveUploadedAttachment(w http.ResponseWriter, r *http.Request, userID uint64) (chat.Attachment, bool) {
	r.Body = http.MaxBytesReader(w, r.Body, h.maxUploadBytes+(1<<20))

	if err := r.ParseMultipartForm(16 << 20); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid multipart upload or file too large")
		return chat.Attachment{}, false
	}

	file, header, err := r.FormFile("file")
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "form field 'file' is required")
		return chat.Attachment{}, false
	}
	defer file.Close()

	storageKey, shaHex, sizeBytes, err := h.store.Save(r.Context(), file, h.maxUploadBytes)
	if err != nil {
		if errors.Is(err, ErrFileTooLarge) {
			httpx.WriteError(w, http.StatusRequestEntityTooLarge, err.Error())
			return chat.Attachment{}, false
		}
		httpx.WriteError(w, http.StatusInternalServerError, "failed to store file")
		return chat.Attachment{}, false
	}

	fileName := filepath.Base(strings.TrimSpace(header.Filename))
	if fileName == "" || fileName == "." {
		fileName = "document"
	}
	mimeType := strings.TrimSpace(header.Header.Get("Content-Type"))
	if mimeType == "" || mimeType == "application/octet-stream" {
		if guessed := mime.TypeByExtension(filepath.Ext(fileName)); guessed != "" {
			mimeType = guessed
		} else {
			mimeType = "application/octet-stream"
		}
	}

	res, err := h.db.ExecContext(
		r.Context(),
		`INSERT INTO attachments (uploader_id, file_name, mime_type, size_bytes, sha256, storage_key)
		 VALUES (?, ?, ?, ?, ?, ?)`,
		userID, fileName, mimeType, sizeBytes, shaHex, storageKey,
	)
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "failed to record attachment")
		return chat.Attachment{}, false
	}
	attIDInt, _ := res.LastInsertId()
	attID := uint64(attIDInt)

	return chat.Attachment{
		ID:          attID,
		UploaderID:  userID,
		FileName:    fileName,
		MimeType:    mimeType,
		SizeBytes:   sizeBytes,
		SHA256:      shaHex,
		DownloadURL: fmt.Sprintf("/v1/documents/%d", attID),
		CreatedAt:   time.Now(),
	}, true
}

// UploadDocument stores an uploaded file and optionally attaches+sends it in a conversation.
func (h *Handlers) UploadDocument(w http.ResponseWriter, r *http.Request) {
	p, _ := auth.FromContext(r.Context())
	att, ok := h.saveUploadedAttachment(w, r, p.UserID)
	if !ok {
		return
	}

	convIDStr := strings.TrimSpace(r.FormValue("conversation_id"))
	var convID uint64
	if convIDStr != "" {
		var err error
		convID, err = strconv.ParseUint(convIDStr, 10, 64)
		if err != nil || convID == 0 {
			httpx.WriteError(w, http.StatusBadRequest, "invalid conversation_id")
			return
		}
		isMember, err := h.chatSvc.IsMember(r.Context(), p.UserID, convID)
		if err != nil {
			httpx.WriteError(w, http.StatusInternalServerError, "failed to verify membership")
			return
		}
		if !isMember {
			httpx.WriteError(w, http.StatusForbidden, "not a member of this conversation")
			return
		}
	}

	if convID > 0 {
		msgType := "document"
		if strings.HasPrefix(att.MimeType, "image/") {
			msgType = "image"
		}
		attID := att.ID
		msg, err := h.chatSvc.SendMessage(r.Context(), chat.SendMessageInput{
			ConversationID: convID,
			SenderID:       p.UserID,
			ClientMsgID:    r.FormValue("client_msg_id"),
			Type:           msgType,
			Body:           r.FormValue("body"),
			AttachmentID:   &attID,
		})
		if err != nil {
			httpx.WriteError(w, http.StatusInternalServerError, "file uploaded but failed to send message")
			return
		}
		httpx.WriteJSON(w, http.StatusCreated, map[string]any{
			"attachment": att,
			"message":    msg,
		})
		return
	}

	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"attachment": att})
}

// UploadAvatar uploads an image and updates the authenticated user's avatar_url in one step.
func (h *Handlers) UploadAvatar(w http.ResponseWriter, r *http.Request) {
	p, _ := auth.FromContext(r.Context())
	att, ok := h.saveUploadedAttachment(w, r, p.UserID)
	if !ok {
		return
	}
	if !strings.HasPrefix(att.MimeType, "image/") {
		httpx.WriteError(w, http.StatusBadRequest, "avatar must be an image file")
		return
	}

	if _, err := h.db.ExecContext(
		r.Context(),
		`UPDATE users SET avatar_url = ? WHERE id = ?`,
		att.DownloadURL, p.UserID,
	); err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "failed to update user avatar")
		return
	}

	var u auth.User
	if err := h.db.QueryRowContext(
		r.Context(),
		`SELECT id, username, display_name, email, avatar_url, last_seen_at, created_at FROM users WHERE id = ?`,
		p.UserID,
	).Scan(&u.ID, &u.Username, &u.DisplayName, &u.Email, &u.AvatarURL, &u.LastSeenAt, &u.CreatedAt); err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "failed to load updated user")
		return
	}

	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"attachment": att,
		"user":       u,
	})
}

// DownloadDocument streams an authorized attachment with HTTP Range support.
func (h *Handlers) DownloadDocument(w http.ResponseWriter, r *http.Request) {
	p, _ := auth.FromContext(r.Context())
	attID, err := httpx.ParseUintParam(r, "id")
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}

	var uploaderID uint64
	var fileName, mimeType, storageKey string
	err = h.db.QueryRowContext(
		r.Context(),
		`SELECT uploader_id, file_name, mime_type, storage_key FROM attachments WHERE id = ?`,
		attID,
	).Scan(&uploaderID, &fileName, &mimeType, &storageKey)
	if errors.Is(err, sql.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "document not found")
		return
	}
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "failed to lookup document")
		return
	}

	if uploaderID != p.UserID {
		var sharedCount int
		err := h.db.QueryRowContext(
			r.Context(),
			`SELECT COUNT(*)
			 FROM messages m
			 JOIN conversation_members cm ON cm.conversation_id = m.conversation_id
			 WHERE m.attachment_id = ? AND m.deleted_at IS NULL AND cm.user_id = ?`,
			attID, p.UserID,
		).Scan(&sharedCount)
		if err != nil {
			httpx.WriteError(w, http.StatusForbidden, "access denied")
			return
		}
		if sharedCount == 0 {
			var avatarCount int
			avatarPath := fmt.Sprintf("/v1/documents/%d", attID)
			_ = h.db.QueryRowContext(
				r.Context(),
				`SELECT COUNT(*) FROM users WHERE avatar_url = ?`,
				avatarPath,
			).Scan(&avatarCount)
			if avatarCount == 0 {
				httpx.WriteError(w, http.StatusForbidden, "access denied")
				return
			}
		}
	}

	f, info, err := h.store.Open(r.Context(), storageKey)
	if err != nil {
		httpx.WriteError(w, http.StatusNotFound, "document file missing from storage")
		return
	}
	defer f.Close()

	disposition := "inline"
	if r.URL.Query().Get("download") == "1" {
		disposition = "attachment"
	}
	w.Header().Set("Content-Type", mimeType)
	w.Header().Set("Content-Disposition", mime.FormatMediaType(disposition, map[string]string{"filename": fileName}))
	w.Header().Set("Cache-Control", "private, max-age=86400")
	http.ServeContent(w, r, fileName, info.ModTime(), f)
}

// ListConversationDocuments returns all documents and images shared in a conversation (Files Vault).
func (h *Handlers) ListConversationDocuments(w http.ResponseWriter, r *http.Request) {
	p, _ := auth.FromContext(r.Context())
	convID, err := httpx.ParseUintParam(r, "id")
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}
	ok, err := h.chatSvc.IsMember(r.Context(), p.UserID, convID)
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "failed to verify membership")
		return
	}
	if !ok {
		httpx.WriteError(w, http.StatusForbidden, "not a member of this conversation")
		return
	}

	kind := strings.TrimSpace(r.URL.Query().Get("kind"))
	query := `
		SELECT a.id, a.uploader_id, a.file_name, a.mime_type, a.size_bytes, a.sha256, a.created_at,
		       m.id, m.sender_id, u.display_name
		FROM messages m
		JOIN attachments a ON a.id = m.attachment_id
		JOIN users u ON u.id = m.sender_id
		WHERE m.conversation_id = ? AND m.deleted_at IS NULL`
	args := []any{convID}
	if kind == "image" {
		query += ` AND a.mime_type LIKE 'image/%'`
	} else if kind == "document" {
		query += ` AND a.mime_type NOT LIKE 'image/%'`
	}
	query += ` ORDER BY m.id DESC LIMIT 100`

	rows, err := h.db.QueryContext(r.Context(), query, args...)
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "failed to list documents")
		return
	}
	defer rows.Close()

	type vaultItem struct {
		chat.Attachment
		MessageID  uint64 `json:"message_id"`
		SenderID   uint64 `json:"sender_id"`
		SenderName string `json:"sender_name"`
	}

	items := make([]vaultItem, 0)
	for rows.Next() {
		var item vaultItem
		if err := rows.Scan(
			&item.ID, &item.UploaderID, &item.FileName, &item.MimeType, &item.SizeBytes,
			&item.SHA256, &item.CreatedAt, &item.MessageID, &item.SenderID, &item.SenderName,
		); err != nil {
			httpx.WriteError(w, http.StatusInternalServerError, "failed to scan documents")
			return
		}
		item.DownloadURL = fmt.Sprintf("/v1/documents/%d", item.ID)
		items = append(items, item)
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"documents": items})
}
