package chat

import (
	"errors"
	"net/http"
	"strconv"

	"funtime/backend/internal/auth"
	"funtime/backend/internal/httpx"
)

// Handlers serves REST endpoints for 1-to-1/group conversations, messages, and the developer API.
type Handlers struct {
	svc *Service
}

// NewHandlers constructs chat HTTP handlers.
func NewHandlers(svc *Service) *Handlers {
	return &Handlers{svc: svc}
}

type createDirectReq struct {
	PeerUserID   uint64 `json:"peer_user_id"`
	PeerUsername string `json:"peer_username"`
}

type createGroupReq struct {
	Title       string   `json:"title"`
	Description string   `json:"description"`
	MemberIDs   []uint64 `json:"member_ids"`
}

type createBroadcastReq struct {
	Title        string   `json:"title"`
	RecipientIDs []uint64 `json:"recipient_ids"`
}

type updateConversationReq struct {
	Title          *string `json:"title"`
	Description    *string `json:"description"`
	AvatarURL      *string `json:"avatar_url"`
	OnlyAdminsPost *bool   `json:"only_admins_post"`
}

type memberRoleReq struct {
	Role string `json:"role"`
}

type pinReq struct {
	Pinned bool `json:"pinned"`
}

type memberReq struct {
	UserID uint64 `json:"user_id"`
}

type sendMessageReq struct {
	ClientMsgID  string  `json:"client_msg_id"`
	Type         string  `json:"type"`
	Body         string  `json:"body"`
	AttachmentID *uint64 `json:"attachment_id"`
	ReplyToID    *uint64 `json:"reply_to_id"`
}

type apiSendMessageReq struct {
	ConversationID    uint64  `json:"conversation_id"`
	RecipientUserID   uint64  `json:"recipient_user_id"`
	RecipientUsername string  `json:"recipient_username"`
	ClientMsgID       string  `json:"client_msg_id"`
	Type              string  `json:"type"`
	Body              string  `json:"body"`
	AttachmentID      *uint64 `json:"attachment_id"`
	ReplyToID         *uint64 `json:"reply_to_id"`
}

type markReadReq struct {
	MessageID uint64 `json:"message_id"`
}

func redactGroupMembersForEmployee(userID uint64, conv Conversation) Conversation {
	if conv.Type == "group" || conv.Type == "broadcast" {
		filtered := make([]Member, 0, 1)
		for _, m := range conv.Members {
			if m.UserID == userID {
				filtered = append(filtered, m)
			}
		}
		conv.Members = filtered
	}
	return conv
}

// ListConversations returns all 1-to-1 and group chats for the authenticated user.
func (h *Handlers) ListConversations(w http.ResponseWriter, r *http.Request) {
	p, _ := auth.FromContext(r.Context())
	convs, err := h.svc.ListConversations(r.Context(), p.UserID)
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "failed to load conversations")
		return
	}
	if p.Role == "member" {
		for i := range convs {
			convs[i] = redactGroupMembersForEmployee(p.UserID, convs[i])
		}
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"conversations": convs})
}

// CreateOrGetDirect opens or creates a 1-to-1 conversation.
func (h *Handlers) CreateOrGetDirect(w http.ResponseWriter, r *http.Request) {
	p, _ := auth.FromContext(r.Context())
	var req createDirectReq
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid JSON payload")
		return
	}
	peerID := req.PeerUserID
	if peerID == 0 && req.PeerUsername != "" {
		resolved, err := h.svc.ResolveUserByUsername(r.Context(), req.PeerUsername)
		if err != nil {
			writeServiceErr(w, err)
			return
		}
		peerID = resolved
	}

	conv, err := h.svc.CreateOrGetDirect(r.Context(), p.UserID, peerID)
	if err != nil {
		writeServiceErr(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"conversation": conv})
}

// CreateGroup creates a new group conversation.
func (h *Handlers) CreateGroup(w http.ResponseWriter, r *http.Request) {
	p, _ := auth.FromContext(r.Context())
	var req createGroupReq
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid JSON payload")
		return
	}
	conv, err := h.svc.CreateGroup(r.Context(), p.UserID, req.Title, req.Description, req.MemberIDs)
	if err != nil {
		writeServiceErr(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"conversation": conv})
}

// CreateBroadcast creates a new 1-to-1 broadcast list.
func (h *Handlers) CreateBroadcast(w http.ResponseWriter, r *http.Request) {
	p, _ := auth.FromContext(r.Context())
	var req createBroadcastReq
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid JSON payload")
		return
	}
	conv, err := h.svc.CreateBroadcast(r.Context(), p.UserID, req.Title, req.RecipientIDs)
	if err != nil {
		writeServiceErr(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"conversation": conv})
}

// UpdateConversation updates group or broadcast settings (admin only).
func (h *Handlers) UpdateConversation(w http.ResponseWriter, r *http.Request) {
	p, _ := auth.FromContext(r.Context())
	convID, err := httpx.ParseUintParam(r, "id")
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}
	var req updateConversationReq
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid JSON payload")
		return
	}
	conv, err := h.svc.UpdateGroupSettings(r.Context(), p.UserID, convID, req.Title, req.Description, req.AvatarURL, req.OnlyAdminsPost)
	if err != nil {
		writeServiceErr(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"conversation": conv})
}

// UpdateGroupMemberRole promotes or demotes a group member.
func (h *Handlers) UpdateGroupMemberRole(w http.ResponseWriter, r *http.Request) {
	p, _ := auth.FromContext(r.Context())
	convID, err := httpx.ParseUintParam(r, "id")
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}
	targetID, err := httpx.ParseUintParam(r, "userId")
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}
	var req memberRoleReq
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid JSON payload")
		return
	}
	conv, err := h.svc.UpdateGroupMemberRole(r.Context(), p.UserID, convID, targetID, req.Role)
	if err != nil {
		writeServiceErr(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"conversation": conv})
}

// PinConversation pins or unpins a conversation for the authenticated user.
func (h *Handlers) PinConversation(w http.ResponseWriter, r *http.Request) {
	p, _ := auth.FromContext(r.Context())
	convID, err := httpx.ParseUintParam(r, "id")
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}
	var req pinReq
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid JSON payload")
		return
	}
	if err := h.svc.PinConversation(r.Context(), p.UserID, convID, req.Pinned); err != nil {
		writeServiceErr(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"pinned": req.Pinned})
}

// DeleteConversation clears and hides a chat (or deletes an owned broadcast list).
func (h *Handlers) DeleteConversation(w http.ResponseWriter, r *http.Request) {
	p, _ := auth.FromContext(r.Context())
	convID, err := httpx.ParseUintParam(r, "id")
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}
	if err := h.svc.DeleteConversationForUser(r.Context(), p.UserID, convID); err != nil {
		writeServiceErr(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"deleted": true})
}

// GetConversation returns a single conversation with members.
func (h *Handlers) GetConversation(w http.ResponseWriter, r *http.Request) {
	p, _ := auth.FromContext(r.Context())
	convID, err := httpx.ParseUintParam(r, "id")
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}
	conv, err := h.svc.GetConversation(r.Context(), p.UserID, convID)
	if err != nil {
		writeServiceErr(w, err)
		return
	}
	if p.Role == "member" {
		conv = redactGroupMembersForEmployee(p.UserID, conv)
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"conversation": conv})
}

// AddGroupMember adds a user to a group conversation.
func (h *Handlers) AddGroupMember(w http.ResponseWriter, r *http.Request) {
	p, _ := auth.FromContext(r.Context())
	convID, err := httpx.ParseUintParam(r, "id")
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}
	var req memberReq
	if err := httpx.DecodeJSON(r, &req); err != nil || req.UserID == 0 {
		httpx.WriteError(w, http.StatusBadRequest, "valid user_id is required")
		return
	}
	if err := h.svc.AddGroupMember(r.Context(), p.UserID, convID, req.UserID); err != nil {
		writeServiceErr(w, err)
		return
	}
	conv, err := h.svc.GetConversation(r.Context(), p.UserID, convID)
	if err != nil {
		writeServiceErr(w, err)
		return
	}
	if p.Role == "member" {
		conv = redactGroupMembersForEmployee(p.UserID, conv)
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"conversation": conv})
}

// RemoveGroupMember removes a user from a group conversation.
func (h *Handlers) RemoveGroupMember(w http.ResponseWriter, r *http.Request) {
	p, _ := auth.FromContext(r.Context())
	convID, err := httpx.ParseUintParam(r, "id")
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}
	targetID, err := httpx.ParseUintParam(r, "userId")
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}
	if err := h.svc.RemoveGroupMember(r.Context(), p.UserID, convID, targetID); err != nil {
		writeServiceErr(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"removed": true})
}

// ListMessages returns cursor-paginated messages for a conversation.
func (h *Handlers) ListMessages(w http.ResponseWriter, r *http.Request) {
	p, _ := auth.FromContext(r.Context())
	convID, err := httpx.ParseUintParam(r, "id")
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}
	beforeID, _ := strconv.ParseUint(r.URL.Query().Get("before_id"), 10, 64)
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))

	msgs, err := h.svc.ListMessages(r.Context(), p.UserID, convID, beforeID, limit)
	if err != nil {
		writeServiceErr(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"messages": msgs})
}

// SearchMessages searches text and document filenames inside a conversation.
func (h *Handlers) SearchMessages(w http.ResponseWriter, r *http.Request) {
	p, _ := auth.FromContext(r.Context())
	convID, err := httpx.ParseUintParam(r, "id")
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}
	msgs, err := h.svc.SearchMessages(r.Context(), p.UserID, convID, r.URL.Query().Get("q"))
	if err != nil {
		writeServiceErr(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"messages": msgs})
}

// SendMessage sends a message into a specific conversation.
func (h *Handlers) SendMessage(w http.ResponseWriter, r *http.Request) {
	p, _ := auth.FromContext(r.Context())
	convID, err := httpx.ParseUintParam(r, "id")
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}
	var req sendMessageReq
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid JSON payload")
		return
	}

	msg, err := h.svc.SendMessage(r.Context(), SendMessageInput{
		ConversationID: convID,
		SenderID:       p.UserID,
		ClientMsgID:    req.ClientMsgID,
		Type:           req.Type,
		Body:           req.Body,
		AttachmentID:   req.AttachmentID,
		ReplyToID:      req.ReplyToID,
	})
	if err != nil {
		writeServiceErr(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"message": msg})
}

// SendAPIMessage is the ergonomic integration endpoint accepting either conversation_id or recipient user/username.
func (h *Handlers) SendAPIMessage(w http.ResponseWriter, r *http.Request) {
	p, _ := auth.FromContext(r.Context())
	var req apiSendMessageReq
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid JSON payload")
		return
	}

	convID := req.ConversationID
	if convID == 0 {
		peerID := req.RecipientUserID
		if peerID == 0 && req.RecipientUsername != "" {
			resolved, err := h.svc.ResolveUserByUsername(r.Context(), req.RecipientUsername)
			if err != nil {
				writeServiceErr(w, err)
				return
			}
			peerID = resolved
		}
		if peerID == 0 {
			httpx.WriteError(w, http.StatusBadRequest, "conversation_id, recipient_user_id, or recipient_username is required")
			return
		}
		conv, err := h.svc.CreateOrGetDirect(r.Context(), p.UserID, peerID)
		if err != nil {
			writeServiceErr(w, err)
			return
		}
		convID = conv.ID
	}

	msg, err := h.svc.SendMessage(r.Context(), SendMessageInput{
		ConversationID: convID,
		SenderID:       p.UserID,
		ClientMsgID:    req.ClientMsgID,
		Type:           req.Type,
		Body:           req.Body,
		AttachmentID:   req.AttachmentID,
		ReplyToID:      req.ReplyToID,
	})
	if err != nil {
		writeServiceErr(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"message": msg})
}

// MarkRead records the caller's read receipt for a conversation.
func (h *Handlers) MarkRead(w http.ResponseWriter, r *http.Request) {
	p, _ := auth.FromContext(r.Context())
	convID, err := httpx.ParseUintParam(r, "id")
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}
	var req markReadReq
	_ = httpx.DecodeJSON(r, &req)
	if err := h.svc.MarkRead(r.Context(), p.UserID, convID, req.MessageID); err != nil {
		writeServiceErr(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"ok": true})
}

type editMessageReq struct {
	Body string `json:"body"`
}

type bulkDeleteMessagesReq struct {
	MessageIDs []uint64 `json:"message_ids"`
}

type forwardMessagesReq struct {
	MessageIDs            []uint64 `json:"message_ids"`
	TargetConversationIDs []uint64 `json:"target_conversation_ids"`
}

// EditMessage updates a message's text body.
func (h *Handlers) EditMessage(w http.ResponseWriter, r *http.Request) {
	p, _ := auth.FromContext(r.Context())
	msgID, err := httpx.ParseUintParam(r, "id")
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}
	var req editMessageReq
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid JSON payload")
		return
	}
	msg, err := h.svc.EditMessage(r.Context(), p.UserID, msgID, req.Body)
	if err != nil {
		writeServiceErr(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"message": msg})
}

// DeleteSingleMessage soft-deletes a single message.
func (h *Handlers) DeleteSingleMessage(w http.ResponseWriter, r *http.Request) {
	p, _ := auth.FromContext(r.Context())
	msgID, err := httpx.ParseUintParam(r, "id")
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}
	convID, err := h.svc.DeleteSingleMessage(r.Context(), p.UserID, msgID)
	if err != nil {
		writeServiceErr(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"deleted":         true,
		"conversation_id": convID,
		"message_id":      msgID,
	})
}

// DeleteBulkMessages soft-deletes multiple messages in a conversation.
func (h *Handlers) DeleteBulkMessages(w http.ResponseWriter, r *http.Request) {
	p, _ := auth.FromContext(r.Context())
	convID, err := httpx.ParseUintParam(r, "id")
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}
	var req bulkDeleteMessagesReq
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid JSON payload")
		return
	}
	deletedIDs, err := h.svc.DeleteMessages(r.Context(), p.UserID, convID, req.MessageIDs)
	if err != nil {
		writeServiceErr(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"deleted_ids":     deletedIDs,
		"conversation_id": convID,
	})
}

// ForwardMessages forwards one or more messages into one or more conversations.
func (h *Handlers) ForwardMessages(w http.ResponseWriter, r *http.Request) {
	p, _ := auth.FromContext(r.Context())
	var req forwardMessagesReq
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid JSON payload")
		return
	}
	msgs, err := h.svc.ForwardMessages(r.Context(), p.UserID, req.MessageIDs, req.TargetConversationIDs)
	if err != nil {
		writeServiceErr(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"messages": msgs})
}

func writeServiceErr(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, ErrForbidden):
		httpx.WriteError(w, http.StatusForbidden, err.Error())
	case errors.Is(err, ErrNotAdmin):
		httpx.WriteError(w, http.StatusForbidden, err.Error())
	case errors.Is(err, ErrWindowExpired):
		httpx.WriteError(w, http.StatusForbidden, err.Error())
	case errors.Is(err, ErrNotFound):
		httpx.WriteError(w, http.StatusNotFound, err.Error())
	case errors.Is(err, ErrBadInput):
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
	default:
		httpx.WriteError(w, http.StatusInternalServerError, "internal server error")
	}
}
