package chat

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"funtime/backend/internal/auth"
	"funtime/backend/internal/httpx"
)

// Status represents a 24-hour ephemeral story (text, link, or image).
type Status struct {
	ID           uint64    `json:"id"`
	UserID       uint64    `json:"user_id"`
	Username     string    `json:"username"`
	DisplayName  string    `json:"display_name"`
	AvatarURL    *string   `json:"avatar_url,omitempty"`
	Type         string    `json:"type"` // "text" | "image"
	TextBody     *string   `json:"text_body,omitempty"`
	LinkURL      *string   `json:"link_url,omitempty"`
	BgColor      string    `json:"bg_color"`
	AttachmentID *uint64   `json:"attachment_id,omitempty"`
	MediaURL     *string   `json:"media_url,omitempty"`
	ViewCount    int       `json:"view_count"`
	ViewedByMe   bool      `json:"viewed_by_me"`
	CreatedAt    time.Time `json:"created_at"`
	ExpiresAt    time.Time `json:"expires_at"`
}

// StatusViewer represents a user who viewed a status (without exposing mobile numbers).
type StatusViewer struct {
	UserID      uint64    `json:"user_id"`
	Username    string    `json:"username"`
	DisplayName string    `json:"display_name"`
	AvatarURL   *string   `json:"avatar_url,omitempty"`
	ViewedAt    time.Time `json:"viewed_at"`
}

// CreateStatusInput creates a 24-hour text, link, or image status.
type CreateStatusInput struct {
	UserID       uint64
	Type         string
	TextBody     string
	LinkURL      string
	BgColor      string
	AttachmentID *uint64
}

// CreateStatus saves a new 24h status for userID.
func (s *Service) CreateStatus(ctx context.Context, in CreateStatusInput) (Status, error) {
	stType := strings.TrimSpace(in.Type)
	if stType == "" {
		if in.AttachmentID != nil && *in.AttachmentID > 0 {
			stType = "image"
		} else {
			stType = "text"
		}
	}
	if stType != "text" && stType != "image" {
		return Status{}, ErrBadInput
	}

	textBody := strings.TrimSpace(in.TextBody)
	linkURL := strings.TrimSpace(in.LinkURL)
	if linkURL != "" && !strings.HasPrefix(linkURL, "http://") && !strings.HasPrefix(linkURL, "https://") {
		linkURL = "https://" + linkURL
	}
	bgColor := strings.TrimSpace(in.BgColor)
	if bgColor == "" || len(bgColor) > 24 {
		bgColor = "#008069"
	}

	if stType == "text" && textBody == "" && linkURL == "" {
		return Status{}, ErrBadInput
	}
	if stType == "image" && (in.AttachmentID == nil || *in.AttachmentID == 0) {
		return Status{}, ErrBadInput
	}

	var textPtr, linkPtr *string
	if textBody != "" {
		textPtr = &textBody
	}
	if linkURL != "" {
		linkPtr = &linkURL
	}

	expiresAt := time.Now().UTC().Add(24 * time.Hour)
	res, err := s.db.ExecContext(
		ctx,
		`INSERT INTO statuses (user_id, type, text_body, link_url, bg_color, attachment_id, expires_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?)`,
		in.UserID, stType, textPtr, linkPtr, bgColor, in.AttachmentID, expiresAt,
	)
	if err != nil {
		return Status{}, err
	}
	idInt, _ := res.LastInsertId()
	return s.getStatusByID(ctx, in.UserID, uint64(idInt))
}

// ListStatuses returns active statuses from the user and anyone sharing a conversation with them.
func (s *Service) ListStatuses(ctx context.Context, userID uint64) ([]Status, error) {
	const q = `
		SELECT st.id, st.user_id, u.username, u.display_name, u.avatar_url,
		       st.type, st.text_body, st.link_url, st.bg_color, st.attachment_id,
		       (SELECT COUNT(*) FROM status_views sv WHERE sv.status_id = st.id AND sv.viewer_id != st.user_id) AS view_count,
		       EXISTS(SELECT 1 FROM status_views sv2 WHERE sv2.status_id = st.id AND sv2.viewer_id = ?) AS viewed_by_me,
		       st.created_at, st.expires_at
		FROM statuses st
		JOIN users u ON u.id = st.user_id
		WHERE st.expires_at > CURRENT_TIMESTAMP(3)
		  AND (
		      st.user_id = ?
		      OR EXISTS (
		          SELECT 1
		          FROM conversation_members cm1
		          JOIN conversation_members cm2 ON cm2.conversation_id = cm1.conversation_id
		          JOIN conversations c ON c.id = cm1.conversation_id
		          WHERE cm1.user_id = st.user_id
		            AND cm2.user_id = ?
		            AND c.type IN ('direct', 'group')
		      )
		  )
		ORDER BY (st.user_id = ?) DESC, st.created_at DESC`

	rows, err := s.db.QueryContext(ctx, q, userID, userID, userID, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := make([]Status, 0)
	for rows.Next() {
		st, err := scanStatusRow(rows)
		if err != nil {
			return nil, err
		}
		items = append(items, st)
	}
	return items, rows.Err()
}

func (s *Service) getStatusByID(ctx context.Context, viewerID, statusID uint64) (Status, error) {
	const q = `
		SELECT st.id, st.user_id, u.username, u.display_name, u.avatar_url,
		       st.type, st.text_body, st.link_url, st.bg_color, st.attachment_id,
		       (SELECT COUNT(*) FROM status_views sv WHERE sv.status_id = st.id AND sv.viewer_id != st.user_id) AS view_count,
		       EXISTS(SELECT 1 FROM status_views sv2 WHERE sv2.status_id = st.id AND sv2.viewer_id = ?) AS viewed_by_me,
		       st.created_at, st.expires_at
		FROM statuses st
		JOIN users u ON u.id = st.user_id
		WHERE st.id = ?`
	rows, err := s.db.QueryContext(ctx, q, viewerID, statusID)
	if err != nil {
		return Status{}, err
	}
	defer rows.Close()
	if !rows.Next() {
		return Status{}, ErrNotFound
	}
	return scanStatusRow(rows)
}

func scanStatusRow(r rowScanner) (Status, error) {
	var st Status
	var attID sql.NullInt64
	if err := r.Scan(
		&st.ID, &st.UserID, &st.Username, &st.DisplayName, &st.AvatarURL,
		&st.Type, &st.TextBody, &st.LinkURL, &st.BgColor, &attID,
		&st.ViewCount, &st.ViewedByMe, &st.CreatedAt, &st.ExpiresAt,
	); err != nil {
		return Status{}, err
	}
	if attID.Valid && attID.Int64 > 0 {
		uid := uint64(attID.Int64)
		st.AttachmentID = &uid
		url := fmt.Sprintf("/v1/documents/%d", uid)
		st.MediaURL = &url
	}
	return st, nil
}

// MarkStatusViewed records a view for statusID by viewerID and returns the updated view count.
func (s *Service) MarkStatusViewed(ctx context.Context, viewerID, statusID uint64) (int, error) {
	var ownerID uint64
	err := s.db.QueryRowContext(
		ctx,
		`SELECT user_id FROM statuses WHERE id = ? AND expires_at > CURRENT_TIMESTAMP(3)`,
		statusID,
	).Scan(&ownerID)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, ErrNotFound
	}
	if err != nil {
		return 0, err
	}

	if viewerID != ownerID {
		if _, err := s.db.ExecContext(
			ctx,
			`INSERT IGNORE INTO status_views (status_id, viewer_id) VALUES (?, ?)`,
			statusID, viewerID,
		); err != nil {
			return 0, err
		}
	}

	var count int
	if err := s.db.QueryRowContext(
		ctx,
		`SELECT COUNT(*) FROM status_views WHERE status_id = ? AND viewer_id != ?`,
		statusID, ownerID,
	).Scan(&count); err != nil {
		return 0, err
	}
	return count, nil
}

// ListStatusViewers returns users who viewed the caller's status.
func (s *Service) ListStatusViewers(ctx context.Context, ownerID, statusID uint64) ([]StatusViewer, error) {
	var actualOwner uint64
	err := s.db.QueryRowContext(ctx, `SELECT user_id FROM statuses WHERE id = ?`, statusID).Scan(&actualOwner)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	if actualOwner != ownerID {
		return nil, ErrForbidden
	}

	const q = `
		SELECT u.id, u.username, u.display_name, u.avatar_url, sv.viewed_at
		FROM status_views sv
		JOIN users u ON u.id = sv.viewer_id
		WHERE sv.status_id = ? AND sv.viewer_id != ?
		ORDER BY sv.viewed_at DESC`

	rows, err := s.db.QueryContext(ctx, q, statusID, ownerID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	viewers := make([]StatusViewer, 0)
	for rows.Next() {
		var v StatusViewer
		if err := rows.Scan(&v.UserID, &v.Username, &v.DisplayName, &v.AvatarURL, &v.ViewedAt); err != nil {
			return nil, err
		}
		viewers = append(viewers, v)
	}
	return viewers, rows.Err()
}

// DeleteStatus deletes an owned status.
func (s *Service) DeleteStatus(ctx context.Context, ownerID, statusID uint64) error {
	var actualOwner uint64
	err := s.db.QueryRowContext(ctx, `SELECT user_id FROM statuses WHERE id = ?`, statusID).Scan(&actualOwner)
	if errors.Is(err, sql.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	if actualOwner != ownerID {
		return ErrForbidden
	}
	_, err = s.db.ExecContext(ctx, `DELETE FROM statuses WHERE id = ? AND user_id = ?`, statusID, ownerID)
	return err
}

// --- Status HTTP Handlers ---

type createStatusReq struct {
	Type         string  `json:"type"`
	TextBody     string  `json:"text_body"`
	LinkURL      string  `json:"link_url"`
	BgColor      string  `json:"bg_color"`
	AttachmentID *uint64 `json:"attachment_id"`
}

// ListStatuses returns active statuses visible to the authenticated user.
func (h *Handlers) ListStatuses(w http.ResponseWriter, r *http.Request) {
	p, _ := auth.FromContext(r.Context())
	items, err := h.svc.ListStatuses(r.Context(), p.UserID)
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "failed to load statuses")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"statuses": items})
}

// CreateStatus creates a text, link, or image status.
func (h *Handlers) CreateStatus(w http.ResponseWriter, r *http.Request) {
	p, _ := auth.FromContext(r.Context())
	var req createStatusReq
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid JSON payload")
		return
	}
	st, err := h.svc.CreateStatus(r.Context(), CreateStatusInput{
		UserID:       p.UserID,
		Type:         req.Type,
		TextBody:     req.TextBody,
		LinkURL:      req.LinkURL,
		BgColor:      req.BgColor,
		AttachmentID: req.AttachmentID,
	})
	if err != nil {
		writeServiceErr(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"status": st})
}

// ViewStatus records that the authenticated user viewed a status.
func (h *Handlers) ViewStatus(w http.ResponseWriter, r *http.Request) {
	p, _ := auth.FromContext(r.Context())
	statusID, err := httpx.ParseUintParam(r, "id")
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}
	count, err := h.svc.MarkStatusViewed(r.Context(), p.UserID, statusID)
	if err != nil {
		writeServiceErr(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"view_count": count})
}

// GetStatusViewers lists viewers of a status owned by the authenticated user.
func (h *Handlers) GetStatusViewers(w http.ResponseWriter, r *http.Request) {
	p, _ := auth.FromContext(r.Context())
	statusID, err := httpx.ParseUintParam(r, "id")
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}
	viewers, err := h.svc.ListStatusViewers(r.Context(), p.UserID, statusID)
	if err != nil {
		writeServiceErr(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"viewers": viewers})
}

// DeleteStatus deletes a status owned by the authenticated user.
func (h *Handlers) DeleteStatus(w http.ResponseWriter, r *http.Request) {
	p, _ := auth.FromContext(r.Context())
	statusID, err := httpx.ParseUintParam(r, "id")
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}
	if err := h.svc.DeleteStatus(r.Context(), p.UserID, statusID); err != nil {
		writeServiceErr(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"deleted": true})
}
