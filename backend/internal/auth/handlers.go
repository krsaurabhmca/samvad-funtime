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

var (
	validUsername = regexp.MustCompile(`^[a-zA-Z0-9_]{3,32}$`)
	validMobile   = regexp.MustCompile(`^\+?[0-9]{7,15}$`)
)

func normalizeMobile(raw string) (string, bool) {
	replacer := strings.NewReplacer(" ", "", "-", "", "(", "", ")", "", ".", "")
	clean := replacer.Replace(strings.TrimSpace(raw))
	if !validMobile.MatchString(clean) {
		return "", false
	}
	return clean, true
}

func generateUsername(displayName, mobile string) string {
	var b strings.Builder
	for _, r := range strings.ToLower(displayName) {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') || r == '_' {
			b.WriteRune(r)
		}
		if b.Len() >= 16 {
			break
		}
	}
	base := b.String()
	if len(base) < 2 {
		base = "user"
	}

	digits := strings.TrimPrefix(mobile, "+")
	if len(digits) > 4 {
		digits = digits[len(digits)-4:]
	}

	suffixBuf := make([]byte, 2)
	_, _ = rand.Read(suffixBuf)
	return base + "_" + digits + "_" + hex.EncodeToString(suffixBuf)
}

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
	Name        string `json:"name"`
	Mobile      string `json:"mobile"`
	Email       string `json:"email"`
	Password    string `json:"password"`
}

type loginReq struct {
	Identifier string `json:"identifier"` // mobile, username, or email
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
	Username    *string `json:"username"`
	Email       *string `json:"email"`
	Mobile      *string `json:"mobile"`
	AvatarURL   *string `json:"avatar_url"`
}

type changePasswordReq struct {
	CurrentPassword string `json:"current_password"`
	NewPassword     string `json:"new_password"`
}

// Register creates a user account (name, mobile, password; username & email optional) and returns a JWT token.
func (h *Handlers) Register(w http.ResponseWriter, r *http.Request) {
	var req registerReq
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid JSON payload")
		return
	}

	req.DisplayName = strings.TrimSpace(req.DisplayName)
	if req.DisplayName == "" {
		req.DisplayName = strings.TrimSpace(req.Name)
	}
	if req.DisplayName == "" || len(req.DisplayName) > 80 {
		httpx.WriteError(w, http.StatusBadRequest, "name must be 1-80 characters")
		return
	}

	mobile, ok := normalizeMobile(req.Mobile)
	if !ok {
		httpx.WriteError(w, http.StatusBadRequest, "valid mobile number (7-15 digits) is required")
		return
	}

	req.Username = strings.ToLower(strings.TrimSpace(req.Username))
	if req.Username == "" {
		req.Username = generateUsername(req.DisplayName, mobile)
	} else if !validUsername.MatchString(req.Username) {
		httpx.WriteError(w, http.StatusBadRequest, "username must be 3-32 alphanumeric or underscore characters")
		return
	}

	var emailVal *string
	req.Email = strings.ToLower(strings.TrimSpace(req.Email))
	if req.Email != "" {
		if !strings.Contains(req.Email, "@") || !strings.Contains(req.Email, ".") || len(req.Email) < 5 {
			httpx.WriteError(w, http.StatusBadRequest, "valid email is required")
			return
		}
		emailVal = &req.Email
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

	role := "user"
	var existingCount int
	if cntErr := h.auth.db.QueryRowContext(r.Context(), `SELECT COUNT(*) FROM users`).Scan(&existingCount); cntErr == nil && existingCount == 0 {
		role = "admin"
	}

	res, err := h.auth.db.ExecContext(
		r.Context(),
		`INSERT INTO users (username, display_name, email, mobile, role, password_hash) VALUES (?, ?, ?, ?, ?, ?)`,
		req.Username, req.DisplayName, emailVal, mobile, role, hash,
	)
	if err != nil {
		var mysqlErr *mysql.MySQLError
		if errors.As(err, &mysqlErr) && mysqlErr.Number == 1062 {
			httpx.WriteError(w, http.StatusConflict, "mobile number, username, or email already exists")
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

// Login authenticates a user by mobile number, username, or email and returns a JWT token.
func (h *Handlers) Login(w http.ResponseWriter, r *http.Request) {
	var req loginReq
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid JSON payload")
		return
	}

	ident := strings.ToLower(strings.TrimSpace(req.Identifier))
	ident = strings.TrimPrefix(ident, "@")
	if ident == "" || req.Password == "" {
		httpx.WriteError(w, http.StatusBadRequest, "mobile/username/email and password are required")
		return
	}

	mobileIdent, ok := normalizeMobile(req.Identifier)
	if !ok {
		mobileIdent = ident
	}

	var user User
	var passwordHash string
	const q = `
		SELECT id, username, display_name, email, mobile, avatar_url, role, created_by, last_seen_at, created_at, password_hash
		FROM users
		WHERE mobile = ? OR email = ? OR username = ?
		LIMIT 1`
	err := h.auth.db.QueryRowContext(r.Context(), q, mobileIdent, ident, ident).Scan(
		&user.ID, &user.Username, &user.DisplayName, &user.Email, &user.Mobile,
		&user.AvatarURL, &user.Role, &user.CreatedBy, &user.LastSeenAt, &user.CreatedAt, &passwordHash,
	)
	if err != nil {
		httpx.WriteError(w, http.StatusUnauthorized, "invalid credentials")
		return
	}
	user.Role = h.auth.EffectiveRole(user.Username, user.Mobile, user.Role)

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

// UpdateProfile updates the authenticated user's profile fields (name, username, email, mobile, avatar).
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

	if req.Username != nil {
		uname := strings.ToLower(strings.TrimSpace(strings.TrimPrefix(*req.Username, "@")))
		if !validUsername.MatchString(uname) {
			httpx.WriteError(w, http.StatusBadRequest, "username must be 3-32 alphanumeric or underscore characters")
			return
		}
		user.Username = uname
	}

	if req.Email != nil {
		em := strings.ToLower(strings.TrimSpace(*req.Email))
		if em == "" {
			user.Email = nil
		} else if !strings.Contains(em, "@") || !strings.Contains(em, ".") || len(em) < 5 {
			httpx.WriteError(w, http.StatusBadRequest, "valid email is required")
			return
		} else {
			user.Email = &em
		}
	}

	if req.Mobile != nil {
		mob, ok := normalizeMobile(*req.Mobile)
		if !ok {
			httpx.WriteError(w, http.StatusBadRequest, "valid mobile number (7-15 digits) is required")
			return
		}
		user.Mobile = &mob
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
		`UPDATE users SET display_name = ?, username = ?, email = ?, mobile = ?, avatar_url = ? WHERE id = ?`,
		user.DisplayName, user.Username, user.Email, user.Mobile, user.AvatarURL, p.UserID,
	); err != nil {
		var mysqlErr *mysql.MySQLError
		if errors.As(err, &mysqlErr) && mysqlErr.Number == 1062 {
			httpx.WriteError(w, http.StatusConflict, "username, email, or mobile number already exists")
			return
		}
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

// SearchUsers finds users; with exact=1 it requires the complete username or mobile number.
func (h *Handlers) SearchUsers(w http.ResponseWriter, r *http.Request) {
	p, _ := FromContext(r.Context())
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	exact := r.URL.Query().Get("exact") == "1" || strings.EqualFold(r.URL.Query().Get("exact"), "true")

	var rows *sql.Rows
	var err error
	if exact {
		if q == "" {
			httpx.WriteJSON(w, http.StatusOK, map[string]any{"users": []User{}})
			return
		}
		uname := strings.ToLower(strings.TrimPrefix(q, "@"))
		mob, _ := normalizeMobile(q)
		const exactQuery = `
			SELECT id, username, display_name, email, mobile, avatar_url, role, last_seen_at, created_at
			FROM users
			WHERE id != ? AND (username = ? OR (? != '' AND mobile = ?))
			LIMIT 5`
		rows, err = h.auth.db.QueryContext(r.Context(), exactQuery, p.UserID, uname, mob, mob)
	} else {
		like := "%" + q + "%"
		const query = `
			SELECT id, username, display_name, email, mobile, avatar_url, role, last_seen_at, created_at
			FROM users
			WHERE id != ? AND (? = '' OR username LIKE ? OR display_name LIKE ? OR email LIKE ? OR mobile LIKE ?)
			ORDER BY display_name ASC
			LIMIT 30`
		rows, err = h.auth.db.QueryContext(r.Context(), query, p.UserID, q, like, like, like, like)
	}
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "failed to search users")
		return
	}
	defer rows.Close()

	users := make([]User, 0)
	for rows.Next() {
		var u User
		if err := rows.Scan(&u.ID, &u.Username, &u.DisplayName, &u.Email, &u.Mobile, &u.AvatarURL, &u.Role, &u.LastSeenAt, &u.CreatedAt); err != nil {
			httpx.WriteError(w, http.StatusInternalServerError, "failed to scan users")
			return
		}
		// Never expose other members' private mobile numbers or email addresses.
		u.Mobile = nil
		u.Email = nil
		users = append(users, u)
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"users": users})
}

// ListContacts returns users who already share a chat or group with the caller, without exposing mobile numbers.
func (h *Handlers) ListContacts(w http.ResponseWriter, r *http.Request) {
	p, ok := FromContext(r.Context())
	if !ok {
		httpx.WriteError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	const q = `
		SELECT DISTINCT u.id, u.username, u.display_name, u.avatar_url, u.role, u.last_seen_at, u.created_at
		FROM users u
		JOIN conversation_members peer_cm ON peer_cm.user_id = u.id
		JOIN conversation_members my_cm ON my_cm.conversation_id = peer_cm.conversation_id AND my_cm.user_id = ?
		JOIN conversations c ON c.id = peer_cm.conversation_id
		WHERE u.id != ?
		  AND c.type IN ('direct', 'group')
		ORDER BY u.display_name ASC`

	rows, err := h.auth.db.QueryContext(r.Context(), q, p.UserID, p.UserID)
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "failed to list contacts")
		return
	}
	defer rows.Close()

	contacts := make([]User, 0)
	for rows.Next() {
		var u User
		if err := rows.Scan(&u.ID, &u.Username, &u.DisplayName, &u.AvatarURL, &u.Role, &u.LastSeenAt, &u.CreatedAt); err != nil {
			httpx.WriteError(w, http.StatusInternalServerError, "failed to scan contacts")
			return
		}
		contacts = append(contacts, u)
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"contacts": contacts})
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

type pushTokenReq struct {
	Platform string `json:"platform"`
	Token    string `json:"token"`
}

// RegisterPushToken saves or refreshes a device push token for the authenticated user.
func (h *Handlers) RegisterPushToken(w http.ResponseWriter, r *http.Request) {
	p, ok := FromContext(r.Context())
	if !ok {
		httpx.WriteError(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	var req pushTokenReq
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid JSON payload")
		return
	}
	req.Token = strings.TrimSpace(req.Token)
	req.Platform = strings.ToLower(strings.TrimSpace(req.Platform))
	if req.Platform == "" {
		req.Platform = "android"
	}
	if req.Token == "" || len(req.Token) > 512 {
		httpx.WriteError(w, http.StatusBadRequest, "valid token is required")
		return
	}
	if _, err := h.auth.db.ExecContext(
		r.Context(),
		`INSERT INTO push_tokens (user_id, platform, token) VALUES (?, ?, ?)
		 ON DUPLICATE KEY UPDATE user_id = VALUES(user_id), platform = VALUES(platform), updated_at = CURRENT_TIMESTAMP(3)`,
		p.UserID, req.Platform, req.Token,
	); err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "failed to save push token")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"registered": true})
}

// DeletePushToken removes a push token on logout.
func (h *Handlers) DeletePushToken(w http.ResponseWriter, r *http.Request) {
	p, ok := FromContext(r.Context())
	if !ok {
		httpx.WriteError(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	var req pushTokenReq
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid JSON payload")
		return
	}
	tok := strings.TrimSpace(req.Token)
	if tok != "" {
		_, _ = h.auth.db.ExecContext(r.Context(), `DELETE FROM push_tokens WHERE user_id = ? AND token = ?`, p.UserID, tok)
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"deleted": true})
}

type adminCreateMemberReq struct {
	DisplayName string `json:"display_name"`
	Username    string `json:"username"`
	Mobile      string `json:"mobile"`
	Password    string `json:"password"`
	Role        string `json:"role"`
}

type adminUpdateMemberReq struct {
	DisplayName *string `json:"display_name"`
	Username    *string `json:"username"`
	Mobile      *string `json:"mobile"`
	Password    *string `json:"password"`
	Role        *string `json:"role"`
}

// ListManagedMembers returns all other user, employee, and admin accounts managed by admins.
func (h *Handlers) ListManagedMembers(w http.ResponseWriter, r *http.Request) {
	p, _ := FromContext(r.Context())
	rows, err := h.auth.db.QueryContext(
		r.Context(),
		`SELECT id, username, display_name, mobile, avatar_url, role, created_by, last_seen_at, created_at
		 FROM users
		 WHERE id != ?
		 ORDER BY id DESC`,
		p.UserID,
	)
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "failed to list members")
		return
	}
	defer rows.Close()

	members := make([]User, 0)
	for rows.Next() {
		var u User
		if err := rows.Scan(&u.ID, &u.Username, &u.DisplayName, &u.Mobile, &u.AvatarURL, &u.Role, &u.CreatedBy, &u.LastSeenAt, &u.CreatedAt); err != nil {
			httpx.WriteError(w, http.StatusInternalServerError, "failed to scan members")
			return
		}
		u.Role = h.auth.EffectiveRole(u.Username, u.Mobile, u.Role)
		members = append(members, u)
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"members": members})
}

// CreateManagedMember creates a restricted member account with admin-chosen login ID and password.
func (h *Handlers) CreateManagedMember(w http.ResponseWriter, r *http.Request) {
	p, _ := FromContext(r.Context())
	var req adminCreateMemberReq
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid JSON payload: "+err.Error())
		return
	}

	req.DisplayName = strings.TrimSpace(req.DisplayName)
	if req.DisplayName == "" || len(req.DisplayName) > 80 {
		httpx.WriteError(w, http.StatusBadRequest, "display_name must be 1-80 characters")
		return
	}

	uname := strings.ToLower(strings.TrimSpace(strings.TrimPrefix(req.Username, "@")))
	if !validUsername.MatchString(uname) {
		httpx.WriteError(w, http.StatusBadRequest, "login ID (username) must be 3-32 alphanumeric or underscore characters")
		return
	}

	var mobPtr *string
	if strings.TrimSpace(req.Mobile) != "" {
		mob, ok := normalizeMobile(req.Mobile)
		if !ok {
			httpx.WriteError(w, http.StatusBadRequest, "valid mobile number (7-15 digits) is required")
			return
		}
		mobPtr = &mob
	}

	if len(req.Password) < 4 {
		httpx.WriteError(w, http.StatusBadRequest, "password must be at least 4 characters")
		return
	}

	hash, err := h.auth.HashPassword(req.Password)
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "failed to hash password")
		return
	}

	role := strings.ToLower(strings.TrimSpace(req.Role))
	if role == "" {
		role = "user"
	}
	if role != "admin" && role != "user" && role != "member" {
		httpx.WriteError(w, http.StatusBadRequest, "role must be 'admin', 'user', or 'member'")
		return
	}

	res, err := h.auth.db.ExecContext(
		r.Context(),
		`INSERT INTO users (username, display_name, mobile, role, created_by, password_hash)
		 VALUES (?, ?, ?, ?, ?, ?)`,
		uname, req.DisplayName, mobPtr, role, p.UserID, hash,
	)
	if err != nil {
		var mysqlErr *mysql.MySQLError
		if errors.As(err, &mysqlErr) && mysqlErr.Number == 1062 {
			httpx.WriteError(w, http.StatusConflict, "login ID or mobile already exists")
			return
		}
		httpx.WriteError(w, http.StatusInternalServerError, "failed to create member")
		return
	}

	id, _ := res.LastInsertId()
	member, err := h.findUserByID(r, uint64(id))
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "failed to load created member")
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"member": member})
}

// UpdateManagedMember lets an admin update another account's name, ID, role, or password.
func (h *Handlers) UpdateManagedMember(w http.ResponseWriter, r *http.Request) {
	p, _ := FromContext(r.Context())
	memberID, err := httpx.ParseUintParam(r, "id")
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}
	if memberID == p.UserID {
		httpx.WriteError(w, http.StatusBadRequest, "cannot modify your own admin account here")
		return
	}
	target, err := h.findUserByID(r, memberID)
	if err != nil {
		httpx.WriteError(w, http.StatusNotFound, "user account not found")
		return
	}

	var req adminUpdateMemberReq
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid JSON payload: "+err.Error())
		return
	}

	if req.DisplayName != nil {
		n := strings.TrimSpace(*req.DisplayName)
		if n == "" || len(n) > 80 {
			httpx.WriteError(w, http.StatusBadRequest, "display_name must be 1-80 characters")
			return
		}
		target.DisplayName = n
	}
	if req.Username != nil {
		u := strings.ToLower(strings.TrimSpace(strings.TrimPrefix(*req.Username, "@")))
		if !validUsername.MatchString(u) {
			httpx.WriteError(w, http.StatusBadRequest, "login ID (username) must be 3-32 alphanumeric or underscore characters")
			return
		}
		target.Username = u
	}
	if req.Mobile != nil {
		raw := strings.TrimSpace(*req.Mobile)
		if raw == "" {
			target.Mobile = nil
		} else {
			mob, ok := normalizeMobile(raw)
			if !ok {
				httpx.WriteError(w, http.StatusBadRequest, "valid mobile number (7-15 digits) is required")
				return
			}
			target.Mobile = &mob
		}
	}
	if req.Role != nil {
		rVal := strings.ToLower(strings.TrimSpace(*req.Role))
		if rVal != "admin" && rVal != "user" && rVal != "member" {
			httpx.WriteError(w, http.StatusBadRequest, "role must be 'admin', 'user', or 'member'")
			return
		}
		target.Role = rVal
	}

	if _, err := h.auth.db.ExecContext(
		r.Context(),
		`UPDATE users SET display_name = ?, username = ?, mobile = ?, role = ? WHERE id = ?`,
		target.DisplayName, target.Username, target.Mobile, target.Role, memberID,
	); err != nil {
		var mysqlErr *mysql.MySQLError
		if errors.As(err, &mysqlErr) && mysqlErr.Number == 1062 {
			httpx.WriteError(w, http.StatusConflict, "login ID or mobile already exists")
			return
		}
		httpx.WriteError(w, http.StatusInternalServerError, "failed to update user")
		return
	}

	if req.Password != nil && *req.Password != "" {
		if len(*req.Password) < 4 {
			httpx.WriteError(w, http.StatusBadRequest, "password must be at least 4 characters")
			return
		}
		hash, hashErr := h.auth.HashPassword(*req.Password)
		if hashErr != nil {
			httpx.WriteError(w, http.StatusInternalServerError, "failed to hash password")
			return
		}
		if _, pwErr := h.auth.db.ExecContext(
			r.Context(),
			`UPDATE users SET password_hash = ? WHERE id = ?`,
			hash, memberID,
		); pwErr != nil {
			httpx.WriteError(w, http.StatusInternalServerError, "failed to update password")
			return
		}
	}

	updated, _ := h.findUserByID(r, memberID)
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"member": updated})
}

// DeleteManagedMember deletes another user, employee, or admin account.
func (h *Handlers) DeleteManagedMember(w http.ResponseWriter, r *http.Request) {
	p, _ := FromContext(r.Context())
	memberID, err := httpx.ParseUintParam(r, "id")
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}
	if memberID == p.UserID {
		httpx.WriteError(w, http.StatusBadRequest, "cannot delete your own account")
		return
	}
	tx, err := h.auth.db.BeginTx(r.Context(), nil)
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "failed to start delete transaction")
		return
	}
	defer func() { _ = tx.Rollback() }()

	// Clean up ON DELETE RESTRICT references (conversations.created_by, messages.sender_id, attachments.uploader_id).
	cleanupQueries := []struct {
		query string
		args  []any
	}{
		{`DELETE c FROM conversations c INNER JOIN conversation_members cm ON cm.conversation_id = c.id WHERE cm.user_id = ? AND c.type = 'direct'`, []any{memberID}},
		{`UPDATE conversations SET created_by = ? WHERE created_by = ?`, []any{p.UserID, memberID}},
		{`DELETE FROM messages WHERE sender_id = ?`, []any{memberID}},
		{`DELETE FROM attachments WHERE uploader_id = ?`, []any{memberID}},
	}
	for _, step := range cleanupQueries {
		if _, err := tx.ExecContext(r.Context(), step.query, step.args...); err != nil {
			httpx.WriteError(w, http.StatusInternalServerError, "failed to delete member: "+err.Error())
			return
		}
	}

	res, err := tx.ExecContext(r.Context(), `DELETE FROM users WHERE id = ?`, memberID)
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "failed to delete member: "+err.Error())
		return
	}
	aff, _ := res.RowsAffected()
	if aff == 0 {
		httpx.WriteError(w, http.StatusNotFound, "member account not found")
		return
	}
	if err := tx.Commit(); err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "failed to finalize member deletion")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"deleted": true})
}

func (h *Handlers) findUserByID(r *http.Request, id uint64) (User, error) {
	var u User
	err := h.auth.db.QueryRowContext(
		r.Context(),
		`SELECT id, username, display_name, email, mobile, avatar_url, role, created_by, last_seen_at, created_at FROM users WHERE id = ?`,
		id,
	).Scan(&u.ID, &u.Username, &u.DisplayName, &u.Email, &u.Mobile, &u.AvatarURL, &u.Role, &u.CreatedBy, &u.LastSeenAt, &u.CreatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return User{}, err
	}
	if err == nil {
		u.Role = h.auth.EffectiveRole(u.Username, u.Mobile, u.Role)
	}
	return u, err
}
