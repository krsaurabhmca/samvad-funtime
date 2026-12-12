package auth

import (
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"errors"
	"net/http"
	"regexp"
	"strings"

	"funtime/backend/internal/httpx"

	"github.com/go-sql-driver/mysql"
)

var validUsername = regexp.MustCompile(`^[a-zA-Z0-9_]{3,32}$`)

// Handlers serves authentication, user search, API keys, and webhook management routes.
type Handlers struct {
	auth *Service
}

// NewHandlers constructs auth HTTP handlers.
func NewHandlers(authService *Service) *Handlers {
	return &Handlers{auth: authService}
}

type registerReq struct {
	Username    string `json:"username"`
	DisplayName string `json:"display_name"`
	Email       string `json:"email"`
	Password    string `json:"password"`
}

type loginReq struct {
	Identifier string `json:"identifier"` // email or username
	Password   string `json:"password"`
}

type createAPIKeyReq struct {
	Name   string `json:"name"`
	Scopes string `json:"scopes"`
}

type createWebhookReq struct {
	URL    string `json:"url"`
	Events string `json:"events"`
}

type updateProfileReq struct {
	DisplayName *string `json:"display_name"`
	AvatarURL   *string `json:"avatar_url"`
}

type changePasswordReq struct {
	CurrentPassword string `json:"current_password"`
	NewPassword     string `json:"new_password"`
}

// Register creates a user account and returns a JWT token.
func (h *Handlers) Register(w http.ResponseWriter, r *http.Request) {
	var req registerReq
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid JSON payload")
		return
	}

	req.Username = strings.ToLower(strings.TrimSpace(req.Username))
	req.DisplayName = strings.TrimSpace(req.DisplayName)
	req.Email = strings.ToLower(strings.TrimSpace(req.Email))

	if !validUsername.MatchString(req.Username) {
		httpx.WriteError(w, http.StatusBadRequest, "username must be 3-32 alphanumeric or underscore characters")
		return
	}
	if req.DisplayName == "" {
		req.DisplayName = req.Username
	}
	if !strings.Contains(req.Email, "@") || len(req.Email) < 5 {
		httpx.WriteError(w, http.StatusBadRequest, "valid email is required")
		return
	}
	if len(req.Password) < 6 {
		httpx.WriteError(w, http.StatusBadRequest, "password must be at least 6 characters")
		return
	}

	hash, err := h.auth.HashPassword(req.Password)
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "failed to hash password")
		return
	}

	res, err := h.auth.db.ExecContext(
		r.Context(),
		`INSERT INTO users (username, display_name, email, password_hash) VALUES (?, ?, ?, ?)`,
		req.Username, req.DisplayName, req.Email, hash,
	)
	if err != nil {
		var mysqlErr *mysql.MySQLError
		if errors.As(err, &mysqlErr) && mysqlErr.Number == 1062 {
			httpx.WriteError(w, http.StatusConflict, "username or email already exists")
			return
		}
		httpx.WriteError(w, http.StatusInternalServerError, "failed to create user")
		return
	}

	id, _ := res.LastInsertId()
	user, err := h.findUserByID(r, uint64(id))
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "failed to load created user")
		return
	}

	token, err := h.auth.IssueJWT(user.ID, user.Username)
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "failed to issue token")
		return
	}

	httpx.WriteJSON(w, http.StatusCreated, map[string]any{
		"token": token,
		"user":  user,
	})
}

// Login authenticates a user by username or email and returns a JWT token.
func (h *Handlers) Login(w http.ResponseWriter, r *http.Request) {
	var req loginReq
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid JSON payload")
		return
	}

	ident := strings.ToLower(strings.TrimSpace(req.Identifier))
	if ident == "" || req.Password == "" {
		httpx.WriteError(w, http.StatusBadRequest, "identifier and password are required")
		return
	}

	var user User
	var passwordHash string
	const q = `
		SELECT id, username, display_name, email, avatar_url, last_seen_at, created_at, password_hash
		FROM users
		WHERE email = ? OR username = ?
		LIMIT 1`
	err := h.auth.db.QueryRowContext(r.Context(), q, ident, ident).Scan(
		&user.ID, &user.Username, &user.DisplayName, &user.Email,
		&user.AvatarURL, &user.LastSeenAt, &user.CreatedAt, &passwordHash,
	)
	if err != nil {
		httpx.WriteError(w, http.StatusUnauthorized, "invalid credentials")
		return
	}

	if !h.auth.CheckPassword(passwordHash, req.Password) {
		httpx.WriteError(w, http.StatusUnauthorized, "invalid credentials")
		return
	}

	token, err := h.auth.IssueJWT(user.ID, user.Username)
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "failed to issue token")
		return
	}

	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"token": token,
		"user":  user,
	})
}

// Me returns the authenticated user's profile.
func (h *Handlers) Me(w http.ResponseWriter, r *http.Request) {
	p, ok := FromContext(r.Context())
	if !ok {
		httpx.WriteError(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	user, err := h.findUserByID(r, p.UserID)
	if err != nil {
		httpx.WriteError(w, http.StatusNotFound, "user not found")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"user": user})
}

// UpdateProfile updates the authenticated user's display name and/or avatar URL.
func (h *Handlers) UpdateProfile(w http.ResponseWriter, r *http.Request) {
	p, ok := FromContext(r.Context())
	if !ok {
		httpx.WriteError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	var req updateProfileReq
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid JSON payload")
		return
	}

	user, err := h.findUserByID(r, p.UserID)
	if err != nil {
		httpx.WriteError(w, http.StatusNotFound, "user not found")
		return
	}

	if req.DisplayName != nil {
		name := strings.TrimSpace(*req.DisplayName)
		if name == "" || len(name) > 80 {
			httpx.WriteError(w, http.StatusBadRequest, "display_name must be 1-80 characters")
			return
		}
		user.DisplayName = name
	}

	if req.AvatarURL != nil {
		avatar := strings.TrimSpace(*req.AvatarURL)
		if avatar == "" {
			user.AvatarURL = nil
		} else if strings.HasPrefix(avatar, "/v1/documents/") || strings.HasPrefix(avatar, "http://") || strings.HasPrefix(avatar, "https://") {
			user.AvatarURL = &avatar
		} else {
			httpx.WriteError(w, http.StatusBadRequest, "invalid avatar_url")
			return
		}
	}

	if _, err := h.auth.db.ExecContext(
		r.Context(),
		`UPDATE users SET display_name = ?, avatar_url = ? WHERE id = ?`,
		user.DisplayName, user.AvatarURL, p.UserID,
	); err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "failed to update profile")
		return
	}

	updated, err := h.findUserByID(r, p.UserID)
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "failed to reload profile")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"user": updated})
}

// ChangePassword updates the authenticated user's password after verifying their current password.
func (h *Handlers) ChangePassword(w http.ResponseWriter, r *http.Request) {
	p, ok := FromContext(r.Context())
	if !ok {
		httpx.WriteError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	var req changePasswordReq
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid JSON payload")
		return
	}
	if len(req.NewPassword) < 6 {
		httpx.WriteError(w, http.StatusBadRequest, "new_password must be at least 6 characters")
		return
	}

	var currentHash string
	if err := h.auth.db.QueryRowContext(
		r.Context(),
		`SELECT password_hash FROM users WHERE id = ?`,
		p.UserID,
	).Scan(&currentHash); err != nil {
		httpx.WriteError(w, http.StatusNotFound, "user not found")
		return
	}

	if !h.auth.CheckPassword(currentHash, req.CurrentPassword) {
		httpx.WriteError(w, http.StatusUnauthorized, "current password is incorrect")
		return
	}

	newHash, err := h.auth.HashPassword(req.NewPassword)
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "failed to hash password")
		return
	}

	if _, err := h.auth.db.ExecContext(
		r.Context(),
		`UPDATE users SET password_hash = ? WHERE id = ?`,
		newHash, p.UserID,
	); err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "failed to update password")
		return
	}

	httpx.WriteJSON(w, http.StatusOK, map[string]any{"updated": true})
}

// SearchUsers finds users by username, display_name, or email.
func (h *Handlers) SearchUsers(w http.ResponseWriter, r *http.Request) {
	p, _ := FromContext(r.Context())
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	like := "%" + q + "%"

	const query = `
		SELECT id, username, display_name, email, avatar_url, last_seen_at, created_at
		FROM users
		WHERE id != ? AND (? = '' OR username LIKE ? OR display_name LIKE ? OR email LIKE ?)
		ORDER BY display_name ASC
		LIMIT 30`
	rows, err := h.auth.db.QueryContext(r.Context(), query, p.UserID, q, like, like, like)
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "failed to search users")
		return
	}
	defer rows.Close()

	users := make([]User, 0)
	for rows.Next() {
		var u User
		if err := rows.Scan(&u.ID, &u.Username, &u.DisplayName, &u.Email, &u.AvatarURL, &u.LastSeenAt, &u.CreatedAt); err != nil {
			httpx.WriteError(w, http.StatusInternalServerError, "failed to scan users")
			return
		}
		users = append(users, u)
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"users": users})
}

// ListAPIKeys returns all API keys owned by the authenticated user.
func (h *Handlers) ListAPIKeys(w http.ResponseWriter, r *http.Request) {
	p, _ := FromContext(r.Context())
	rows, err := h.auth.db.QueryContext(
		r.Context(),
		`SELECT id, name, key_prefix, scopes, last_used_at, revoked_at, created_at
		 FROM api_keys WHERE user_id = ? ORDER BY id DESC`,
		p.UserID,
	)
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "failed to list api keys")
		return
	}
	defer rows.Close()

	keys := make([]APIKeyRecord, 0)
	for rows.Next() {
		var k APIKeyRecord
		if err := rows.Scan(&k.ID, &k.Name, &k.KeyPrefix, &k.Scopes, &k.LastUsedAt, &k.RevokedAt, &k.CreatedAt); err != nil {
			httpx.WriteError(w, http.StatusInternalServerError, "failed to scan api keys")
			return
		}
		keys = append(keys, k)
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"api_keys": keys})
}

// CreateAPIKey mints a new developer API key and returns the raw secret once.
func (h *Handlers) CreateAPIKey(w http.ResponseWriter, r *http.Request) {
	p, _ := FromContext(r.Context())
	var req createAPIKeyReq
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid JSON payload")
		return
	}
	req.Name = strings.TrimSpace(req.Name)
	if req.Name == "" {
		httpx.WriteError(w, http.StatusBadRequest, "name is required")
		return
	}
	if strings.TrimSpace(req.Scopes) == "" {
		req.Scopes = "messages:write,conversations:read,documents:write"
	}

	raw, prefix, hash, err := GenerateAPIKey()
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "failed to generate api key")
		return
	}

	res, err := h.auth.db.ExecContext(
		r.Context(),
		`INSERT INTO api_keys (user_id, name, key_prefix, key_hash, scopes) VALUES (?, ?, ?, ?, ?)`,
		p.UserID, req.Name, prefix, hash, req.Scopes,
	)
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "failed to save api key")
		return
	}
	id, _ := res.LastInsertId()

	httpx.WriteJSON(w, http.StatusCreated, map[string]any{
		"id":         id,
		"name":       req.Name,
		"key_prefix": prefix,
		"scopes":     req.Scopes,
		"api_key":    raw,
	})
}

// RevokeAPIKey revokes an owned API key.
func (h *Handlers) RevokeAPIKey(w http.ResponseWriter, r *http.Request) {
	p, _ := FromContext(r.Context())
	id, err := httpx.ParseUintParam(r, "id")
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}
	res, err := h.auth.db.ExecContext(
		r.Context(),
		`UPDATE api_keys SET revoked_at = CURRENT_TIMESTAMP(3) WHERE id = ? AND user_id = ? AND revoked_at IS NULL`,
		id, p.UserID,
	)
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "failed to revoke api key")
		return
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		httpx.WriteError(w, http.StatusNotFound, "api key not found")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"revoked": true})
}

// ListWebhooks returns webhooks created by the authenticated user.
func (h *Handlers) ListWebhooks(w http.ResponseWriter, r *http.Request) {
	p, _ := FromContext(r.Context())
	rows, err := h.auth.db.QueryContext(
		r.Context(),
		`SELECT id, url, events, active, created_at FROM webhooks WHERE user_id = ? ORDER BY id DESC`,
		p.UserID,
	)
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "failed to list webhooks")
		return
	}
	defer rows.Close()

	list := make([]WebhookRecord, 0)
	for rows.Next() {
		var item WebhookRecord
		if err := rows.Scan(&item.ID, &item.URL, &item.Events, &item.Active, &item.CreatedAt); err != nil {
			httpx.WriteError(w, http.StatusInternalServerError, "failed to scan webhooks")
			return
		}
		list = append(list, item)
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"webhooks": list})
}

// CreateWebhook registers a webhook URL and returns its HMAC signing secret once.
func (h *Handlers) CreateWebhook(w http.ResponseWriter, r *http.Request) {
	p, _ := FromContext(r.Context())
	var req createWebhookReq
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid JSON payload")
		return
	}
	req.URL = strings.TrimSpace(req.URL)
	if !strings.HasPrefix(req.URL, "http://") && !strings.HasPrefix(req.URL, "https://") {
		httpx.WriteError(w, http.StatusBadRequest, "webhook url must start with http:// or https://")
		return
	}
	if strings.TrimSpace(req.Events) == "" {
		req.Events = "message.created,document.uploaded"
	}

	secretBuf := make([]byte, 24)
	if _, err := rand.Read(secretBuf); err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "failed to generate webhook secret")
		return
	}
	secret := "whsec_" + hex.EncodeToString(secretBuf)

	res, err := h.auth.db.ExecContext(
		r.Context(),
		`INSERT INTO webhooks (user_id, url, secret, events) VALUES (?, ?, ?, ?)`,
		p.UserID, req.URL, secret, req.Events,
	)
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "failed to create webhook")
		return
	}
	id, _ := res.LastInsertId()

	httpx.WriteJSON(w, http.StatusCreated, map[string]any{
		"id":     id,
		"url":    req.URL,
		"events": req.Events,
		"secret": secret,
	})
}

// DeleteWebhook deletes an owned webhook.
func (h *Handlers) DeleteWebhook(w http.ResponseWriter, r *http.Request) {
	p, _ := FromContext(r.Context())
	id, err := httpx.ParseUintParam(r, "id")
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}
	res, err := h.auth.db.ExecContext(r.Context(), `DELETE FROM webhooks WHERE id = ? AND user_id = ?`, id, p.UserID)
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "failed to delete webhook")
		return
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		httpx.WriteError(w, http.StatusNotFound, "webhook not found")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"deleted": true})
}

func (h *Handlers) findUserByID(r *http.Request, id uint64) (User, error) {
	var u User
	err := h.auth.db.QueryRowContext(
		r.Context(),
		`SELECT id, username, display_name, email, avatar_url, last_seen_at, created_at FROM users WHERE id = ?`,
		id,
	).Scan(&u.ID, &u.Username, &u.DisplayName, &u.Email, &u.AvatarURL, &u.LastSeenAt, &u.CreatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return User{}, err
	}
	return u, err
}
