package storage

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"net/url"
	"path"
	"strconv"
	"strings"
	"time"

	"funtime/backend/internal/auth"
	"funtime/backend/internal/chat"
	"funtime/backend/internal/httpx"
	"funtime/backend/internal/preview"
)

type unifiedSendReq struct {
	ConversationID    uint64  `json:"conversation_id"`
	RecipientUserID   uint64  `json:"recipient_user_id"`
	RecipientUsername string  `json:"recipient_username"`
	RecipientMobile   string  `json:"recipient_mobile"`
	To                string  `json:"to"`
	ClientMsgID       string  `json:"client_msg_id"`
	Type              string  `json:"type"`
	Body              string  `json:"body"`
	Text              string  `json:"text"`
	Caption           string  `json:"caption"`
	AttachmentID      *uint64 `json:"attachment_id"`
	ReplyToID         *uint64 `json:"reply_to_id"`
	FileBase64        string  `json:"file_base64"`
	FileURL           string  `json:"file_url"`
	AttachmentURL     string  `json:"attachment_url"`
	FileName          string  `json:"file_name"`
	MimeType          string  `json:"mime_type"`
}

func firstNonEmpty(vals ...string) string {
	for _, v := range vals {
		if t := strings.TrimSpace(v); t != "" {
			return t
		}
	}
	return ""
}

func messageTypeFromMime(mimeType string) string {
	switch {
	case strings.HasPrefix(mimeType, "image/"):
		return "image"
	case strings.HasPrefix(mimeType, "audio/"):
		return "audio"
	default:
		return "document"
	}
}

func (h *Handlers) writeChatErr(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, chat.ErrForbidden), errors.Is(err, chat.ErrNotAdmin), errors.Is(err, chat.ErrWindowExpired):
		httpx.WriteError(w, http.StatusForbidden, err.Error())
	case errors.Is(err, chat.ErrNotFound):
		httpx.WriteError(w, http.StatusNotFound, err.Error())
	case errors.Is(err, chat.ErrBadInput):
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
	default:
		httpx.WriteError(w, http.StatusInternalServerError, "failed to send message")
	}
}

func (h *Handlers) resolveMultipartTarget(w http.ResponseWriter, r *http.Request, p auth.Principal) (uint64, bool, bool) {
	convStr := strings.TrimSpace(r.FormValue("conversation_id"))
	recIDStr := strings.TrimSpace(r.FormValue("recipient_user_id"))
	recUname := strings.TrimSpace(r.FormValue("recipient_username"))
	recMobile := strings.TrimSpace(r.FormValue("recipient_mobile"))
	to := strings.TrimSpace(r.FormValue("to"))

	if convStr == "" && recIDStr == "" && recUname == "" && recMobile == "" && to == "" {
		return 0, false, true
	}

	var convID, recID uint64
	if convStr != "" {
		v, err := strconv.ParseUint(convStr, 10, 64)
		if err != nil || v == 0 {
			httpx.WriteError(w, http.StatusBadRequest, "invalid conversation_id")
			return 0, false, false
		}
		convID = v
	}
	if recIDStr != "" {
		v, err := strconv.ParseUint(recIDStr, 10, 64)
		if err != nil || v == 0 {
			httpx.WriteError(w, http.StatusBadRequest, "invalid recipient_user_id")
			return 0, false, false
		}
		recID = v
	}

	resolved, err := h.chatSvc.ResolveConversationTarget(
		r.Context(),
		p.UserID,
		p.Role != "member",
		convID,
		recID,
		recUname,
		recMobile,
		to,
	)
	if err != nil {
		h.writeChatErr(w, err)
		return 0, false, false
	}
	return resolved, true, true
}

func (h *Handlers) saveBase64Attachment(
	ctx context.Context,
	userID uint64,
	rawBase64, fileName, mimeType string,
) (chat.Attachment, error) {
	encoded := strings.TrimSpace(rawBase64)
	if strings.HasPrefix(encoded, "data:") {
		if comma := strings.Index(encoded, ","); comma > 0 {
			meta := encoded[5:comma]
			if semi := strings.Index(meta, ";"); semi > 0 && mimeType == "" {
				mimeType = meta[:semi]
			}
			encoded = encoded[comma+1:]
		}
	}
	raw, err := base64.StdEncoding.DecodeString(encoded)
	if err != nil {
		raw, err = base64.RawStdEncoding.DecodeString(encoded)
		if err != nil {
			return chat.Attachment{}, errors.New("invalid base64 file data")
		}
	}
	if fileName == "" && mimeType != "" {
		if exts, _ := mime.ExtensionsByType(mimeType); len(exts) > 0 {
			fileName = "attachment" + exts[0]
		}
	}
	return h.saveReaderAttachment(ctx, userID, fileName, mimeType, bytes.NewReader(raw))
}

func (h *Handlers) saveURLAttachment(
	ctx context.Context,
	userID uint64,
	rawURL, fileName, mimeType string,
) (chat.Attachment, error) {
	if err := preview.ValidatePublicURL(rawURL); err != nil {
		return chat.Attachment{}, err
	}
	client := preview.NewSafeHTTPClient(20 * time.Second)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, strings.TrimSpace(rawURL), nil)
	if err != nil {
		return chat.Attachment{}, errors.New("invalid file_url")
	}
	resp, err := client.Do(req)
	if err != nil {
		return chat.Attachment{}, errors.New("could not fetch file_url")
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return chat.Attachment{}, errors.New("file_url returned non-2xx status")
	}

	if fileName == "" {
		if cd := resp.Header.Get("Content-Disposition"); cd != "" {
			if _, params, err := mime.ParseMediaType(cd); err == nil && params["filename"] != "" {
				fileName = params["filename"]
			}
		}
		if fileName == "" {
			if parsed, err := url.Parse(rawURL); err == nil {
				base := path.Base(parsed.Path)
				if base != "" && base != "/" && base != "." {
					fileName = base
				}
			}
		}
	}
	if mimeType == "" {
		mimeType = resp.Header.Get("Content-Type")
	}
	return h.saveReaderAttachment(ctx, userID, fileName, mimeType, resp.Body)
}

// SendUnified is the simple single endpoint (POST /v1/send and POST /v1/messages)
// for sending text, links, images, audio, PDFs, and any attachment via JSON or multipart/form-data.
func (h *Handlers) SendUnified(w http.ResponseWriter, r *http.Request) {
	p, _ := auth.FromContext(r.Context())
	ct := strings.ToLower(r.Header.Get("Content-Type"))

	var (
		convID      uint64
		msgType     string
		body        string
		clientMsgID string
		replyToPtr  *uint64
		attIDPtr    *uint64
		newAtt      *chat.Attachment
	)

	if strings.HasPrefix(ct, "multipart/form-data") {
		r.Body = http.MaxBytesReader(w, r.Body, h.maxUploadBytes+(1<<20))
		if err := r.ParseMultipartForm(16 << 20); err != nil {
			httpx.WriteError(w, http.StatusBadRequest, "invalid multipart upload or file too large")
			return
		}

		resolved, hasTarget, ok := h.resolveMultipartTarget(w, r, p)
		if !ok {
			return
		}
		if !hasTarget || resolved == 0 {
			httpx.WriteError(w, http.StatusBadRequest, "target required: conversation_id, to, recipient_username, recipient_mobile, or recipient_user_id")
			return
		}
		convID = resolved
		msgType = strings.TrimSpace(r.FormValue("type"))
		body = firstNonEmpty(r.FormValue("body"), r.FormValue("text"), r.FormValue("caption"))
		clientMsgID = r.FormValue("client_msg_id")

		if replyStr := strings.TrimSpace(r.FormValue("reply_to_id")); replyStr != "" {
			if rid, err := strconv.ParseUint(replyStr, 10, 64); err == nil && rid > 0 {
				replyToPtr = &rid
			}
		}
		if attStr := strings.TrimSpace(r.FormValue("attachment_id")); attStr != "" {
			if aid, err := strconv.ParseUint(attStr, 10, 64); err == nil && aid > 0 {
				attIDPtr = &aid
			}
		}

		file, header, err := r.FormFile("file")
		if err != nil && !errors.Is(err, http.ErrMissingFile) {
			httpx.WriteError(w, http.StatusBadRequest, "failed to read form field 'file'")
			return
		}
		if err == nil {
			defer file.Close()
			att, saveErr := h.saveReaderAttachment(r.Context(), p.UserID, header.Filename, header.Header.Get("Content-Type"), file)
			if saveErr != nil {
				h.writeAttachmentErr(w, saveErr)
				return
			}
			newAtt = &att
			attIDPtr = &att.ID
			if msgType == "" {
				msgType = messageTypeFromMime(att.MimeType)
			}
		}
	} else {
		maxJSONBytes := h.maxUploadBytes*2 + (2 << 20)
		var req unifiedSendReq
		dec := json.NewDecoder(io.LimitReader(r.Body, maxJSONBytes))
		dec.DisallowUnknownFields()
		if err := dec.Decode(&req); err != nil {
			httpx.WriteError(w, http.StatusBadRequest, "invalid JSON payload: "+err.Error())
			return
		}

		resolved, err := h.chatSvc.ResolveConversationTarget(
			r.Context(),
			p.UserID,
			p.Role != "member",
			req.ConversationID,
			req.RecipientUserID,
			req.RecipientUsername,
			req.RecipientMobile,
			req.To,
		)
		if err != nil {
			h.writeChatErr(w, err)
			return
		}
		convID = resolved
		msgType = strings.TrimSpace(req.Type)
		body = firstNonEmpty(req.Body, req.Text, req.Caption)
		clientMsgID = req.ClientMsgID
		replyToPtr = req.ReplyToID
		attIDPtr = req.AttachmentID

		if attIDPtr == nil {
			if strings.TrimSpace(req.FileBase64) != "" {
				att, err := h.saveBase64Attachment(r.Context(), p.UserID, req.FileBase64, req.FileName, req.MimeType)
				if err != nil {
					if errors.Is(err, ErrFileTooLarge) {
						httpx.WriteError(w, http.StatusRequestEntityTooLarge, err.Error())
					} else {
						httpx.WriteError(w, http.StatusBadRequest, err.Error())
					}
					return
				}
				newAtt = &att
				attIDPtr = &att.ID
				if msgType == "" {
					msgType = messageTypeFromMime(att.MimeType)
				}
			} else if urlStr := firstNonEmpty(req.FileURL, req.AttachmentURL); urlStr != "" {
				att, err := h.saveURLAttachment(r.Context(), p.UserID, urlStr, req.FileName, req.MimeType)
				if err != nil {
					if errors.Is(err, ErrFileTooLarge) {
						httpx.WriteError(w, http.StatusRequestEntityTooLarge, err.Error())
					} else {
						httpx.WriteError(w, http.StatusBadRequest, err.Error())
					}
					return
				}
				newAtt = &att
				attIDPtr = &att.ID
				if msgType == "" {
					msgType = messageTypeFromMime(att.MimeType)
				}
			}
		}
	}

	msg, err := h.chatSvc.SendMessage(r.Context(), chat.SendMessageInput{
		ConversationID: convID,
		SenderID:       p.UserID,
		ClientMsgID:    clientMsgID,
		Type:           msgType,
		Body:           body,
		AttachmentID:   attIDPtr,
		ReplyToID:      replyToPtr,
	})
	if err != nil {
		h.writeChatErr(w, err)
		return
	}

	resp := map[string]any{"message": msg}
	if newAtt != nil {
		resp["attachment"] = *newAtt
	}
	httpx.WriteJSON(w, http.StatusCreated, resp)
}
