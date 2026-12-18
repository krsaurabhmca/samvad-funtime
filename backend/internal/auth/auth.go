package auth

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"net/http"
	"strings"
	"time"

	"funtime/backend/internal/httpx"

	"github.com/golang-jwt/jwt/v5"
	"golang.org/x/crypto/bcrypt"
)

type contextKey string

const principalKey contextKey = "funtime_principal"

// Principal represents the authenticated caller (via JWT or API key).
type Principal struct {
	UserID   uint64
	Username string
	AuthType string // "jwt" or "api_key"
	Scopes   string
	Role     string
}

// User is the public user profile returned by APIs.
type User struct {
	ID          uint64     `json:"id"`
	Username    string     `json:"username"`
	DisplayName string     `json:"display_name"`
	Email       *string    `json:"email,omitempty"`
	Mobile      *string    `json:"mobile,omitempty"`
	AvatarURL   *string    `json:"avatar_url,omitempty"`
	Role        string     `json:"role"`
	CreatedBy   *uint64    `json:"created_by,omitempty"`
	LastSeenAt  *time.Time `json:"last_seen_at,omitempty"`
	CreatedAt   time.Time  `json:"created_at"`
}

// APIKeyRecord represents a developer API key without exposing the secret hash.
type APIKeyRecord struct {
	ID         uint64     `json:"id"`
	Name       string     `json:"name"`
	KeyPrefix  string     `json:"key_prefix"`
	Scopes     string     `json:"scopes"`
	LastUsedAt *time.Time `json:"last_used_at,omitempty"`
	RevokedAt  *time.Time `json:"revoked_at,omitempty"`
	CreatedAt  time.Time  `json:"created_at"`
}

// WebhookRecord represents an active or inactive webhook endpoint.
type WebhookRecord struct {
	ID        uint64    `json:"id"`
	URL       string    `json:"url"`
	Events    string    `json:"events"`
	Active    bool      `json:"active"`
	CreatedAt time.Time `json:"created_at"`
}

type claims struct {
	UserID   uint64 `json:"uid"`
	Username string `json:"usr"`
	jwt.RegisteredClaims
}

// Service handles JWT issuance, password hashing, and API key verification.
type Service struct {
	db        *sql.DB
	jwtSecret []byte
	jwtTTL    time.Duration
	adminSet  map[string]struct{}
}

// NewService creates a new auth Service.
func NewService(database *sql.DB, jwtSecret string, jwtTTL time.Duration) *Service {
	return &Service{
		db:        database,
		jwtSecret: []byte(jwtSecret),
		jwtTTL:    jwtTTL,
		adminSet:  make(map[string]struct{}),
	}
}

// SetAdminIdentifiers configures usernames/mobiles that are always granted admin role.
func (s *Service) SetAdminIdentifiers(items []string) {
	m := make(map[string]struct{}, len(items))
	for _, raw := range items {
		clean := strings.ToLower(strings.TrimSpace(strings.TrimPrefix(raw, "@")))
		if clean != "" {
			m[clean] = struct{}{}
		}
	}
	s.adminSet = m
}

// EffectiveRole resolves the caller's role taking ADMIN_USERNAMES overrides into account.
func (s *Service) EffectiveRole(username string, mobile *string, dbRole string) string {
	uname := strings.ToLower(strings.TrimSpace(username))
	if _, ok := s.adminSet[uname]; ok {
		return "admin"
	}
	if mobile != nil {
		if _, ok := s.adminSet[strings.ToLower(strings.TrimSpace(*mobile))]; ok {
			return "admin"
		}
	}
	r := strings.ToLower(strings.TrimSpace(dbRole))
	if r == "" {
		return "user"
	}
	return r
}

// EnsureInitialAdmin promotes the earliest user account to admin if no admin exists yet.
func (s *Service) EnsureInitialAdmin(ctx context.Context) {
	if s.db == nil {
		return
	}
	var adminCount int
	if err := s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM users WHERE role = 'admin'`).Scan(&adminCount); err != nil || adminCount > 0 {
		return
	}
	var firstID uint64
	if err := s.db.QueryRowContext(ctx, `SELECT id FROM users ORDER BY id ASC LIMIT 1`).Scan(&firstID); err == nil && firstID > 0 {
		_, _ = s.db.ExecContext(ctx, `UPDATE users SET role = 'admin' WHERE id = ?`, firstID)
	}
}

// ResolveRole looks up the user's current effective role from MySQL.
func (s *Service) ResolveRole(ctx context.Context, userID uint64) string {
	if s.db == nil || userID == 0 {
		return "user"
	}
	var username, dbRole string
	var mobile *string
	err := s.db.QueryRowContext(ctx, `SELECT username, mobile, role FROM users WHERE id = ?`, userID).Scan(&username, &mobile, &dbRole)
	if err != nil {
		return "user"
	}
	return s.EffectiveRole(username, mobile, dbRole)
}

// HashPassword hashes a plaintext password with bcrypt.
func (s *Service) HashPassword(password string) (string, error) {
	b, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	return string(b), err
}

// CheckPassword compares a bcrypt hash against a plaintext password.
func (s *Service) CheckPassword(hash, password string) bool {
	return bcrypt.CompareHashAndPassword([]byte(hash), []byte(password)) == nil
}

// IssueJWT creates a signed HS256 JWT token for a user.
func (s *Service) IssueJWT(userID uint64, username string) (string, error) {
	now := time.Now()
	c := claims{
		UserID:   userID,
		Username: username,
		RegisteredClaims: jwt.RegisteredClaims{
			IssuedAt:  jwt.NewNumericDate(now),
			ExpiresAt: jwt.NewNumericDate(now.Add(s.jwtTTL)),
		},
	}
	tok := jwt.NewWithClaims(jwt.SigningMethodHS256, c)
	return tok.SignedString(s.jwtSecret)
}

// VerifyJWT validates a JWT string and returns the Principal.
func (s *Service) VerifyJWT(tokenStr string) (Principal, error) {
	parsed, err := jwt.ParseWithClaims(tokenStr, &claims{}, func(t *jwt.Token) (any, error) {
		if _, ok := t.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, errors.New("unexpected signing method")
		}
		return s.jwtSecret, nil
	})
	if err != nil {
		return Principal{}, err
	}
	c, ok := parsed.Claims.(*claims)
	if !ok || !parsed.Valid || c.UserID == 0 {
		return Principal{}, errors.New("invalid token claims")
	}
	return Principal{
		UserID:   c.UserID,
		Username: c.Username,
		AuthType: "jwt",
		Scopes:   "*",
	}, nil
}

// GenerateAPIKey creates a random API key ("ft_live_...") and returns (rawKey, prefix, sha256Hash).
func GenerateAPIKey() (string, string, string, error) {
	buf := make([]byte, 24)
	if _, err := rand.Read(buf); err != nil {
		return "", "", "", err
	}
	raw := "ft_live_" + hex.EncodeToString(buf)
	prefix := raw[:16]
	return raw, prefix, HashToken(raw), nil
}

// HashToken returns the lowercase SHA-256 hex digest of a secret token.
func HashToken(raw string) string {
	sum := sha256.Sum256([]byte(raw))
	return hex.EncodeToString(sum[:])
}

// VerifyAPIKey looks up an active API key in MySQL and updates last_used_at.
func (s *Service) VerifyAPIKey(ctx context.Context, rawKey string) (Principal, error) {
	keyHash := HashToken(rawKey)
	var keyID, userID uint64
	var username, scopes string

	const q = `
		SELECT k.id, k.user_id, u.username, k.scopes
		FROM api_keys k
		JOIN users u ON u.id = k.user_id
		WHERE k.key_hash = ? AND k.revoked_at IS NULL
		LIMIT 1`
	if err := s.db.QueryRowContext(ctx, q, keyHash).Scan(&keyID, &userID, &username, &scopes); err != nil {
		return Principal{}, err
	}

	_, _ = s.db.ExecContext(ctx, "UPDATE api_keys SET last_used_at = CURRENT_TIMESTAMP(3) WHERE id = ?", keyID)

	return Principal{
		UserID:   userID,
		Username: username,
		AuthType: "api_key",
		Scopes:   scopes,
	}, nil
}

// AuthenticateRequest extracts a Principal from Authorization Bearer, X-API-Key, or ?token=.
func (s *Service) AuthenticateRequest(r *http.Request) (Principal, error) {
	if apiKey := strings.TrimSpace(r.Header.Get("X-API-Key")); apiKey != "" {
		return s.VerifyAPIKey(r.Context(), apiKey)
	}

	authz := strings.TrimSpace(r.Header.Get("Authorization"))
	if strings.HasPrefix(strings.ToLower(authz), "bearer ") {
		token := strings.TrimSpace(authz[7:])
		if strings.HasPrefix(token, "ft_live_") {
			return s.VerifyAPIKey(r.Context(), token)
		}
		return s.VerifyJWT(token)
	}

	if qTok := strings.TrimSpace(r.URL.Query().Get("token")); qTok != "" {
		if strings.HasPrefix(qTok, "ft_live_") {
			return s.VerifyAPIKey(r.Context(), qTok)
		}
		return s.VerifyJWT(qTok)
	}

	return Principal{}, errors.New("missing authentication credentials")
}

// Middleware enforces JWT or API-key authentication on protected routes.
func (s *Service) Middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		p, err := s.AuthenticateRequest(r)
		if err != nil {
			httpx.WriteError(w, http.StatusUnauthorized, "unauthorized")
			return
		}
		p.Role = s.ResolveRole(r.Context(), p.UserID)
		ctx := context.WithValue(r.Context(), principalKey, p)
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

// RequireNonMember blocks restricted 'member' (Employee) accounts from accessing non-chat features.
func (s *Service) RequireNonMember(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		p, ok := FromContext(r.Context())
		if !ok {
			httpx.WriteError(w, http.StatusUnauthorized, "unauthorized")
			return
		}
		if p.Role == "" {
			p.Role = s.ResolveRole(r.Context(), p.UserID)
		}
		if p.Role == "member" {
			httpx.WriteError(w, http.StatusForbidden, "this account can only send messages and use existing chats")
			return
		}
		next.ServeHTTP(w, r)
	})
}

// RequireAdmin allows only platform administrators.
func (s *Service) RequireAdmin(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		p, ok := FromContext(r.Context())
		if !ok {
			httpx.WriteError(w, http.StatusUnauthorized, "unauthorized")
			return
		}
		if p.Role == "" {
			p.Role = s.ResolveRole(r.Context(), p.UserID)
		}
		if p.Role != "admin" {
			httpx.WriteError(w, http.StatusForbidden, "admin privileges required")
			return
		}
		next.ServeHTTP(w, r)
	})
}

// FromContext retrieves the authenticated Principal from the request context.
func FromContext(ctx context.Context) (Principal, bool) {
	p, ok := ctx.Value(principalKey).(Principal)
	return p, ok
}
