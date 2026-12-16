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
}

// User is the public user profile returned by APIs.
type User struct {
	ID          uint64     `json:"id"`
	Username    string     `json:"username"`
	DisplayName string     `json:"display_name"`
	Email       *string    `json:"email,omitempty"`
	Mobile      *string    `json:"mobile,omitempty"`
	AvatarURL   *string    `json:"avatar_url,omitempty"`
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
}

// NewService creates a new auth Service.
func NewService(database *sql.DB, jwtSecret string, jwtTTL time.Duration) *Service {
	return &Service{
		db:        database,
		jwtSecret: []byte(jwtSecret),
		jwtTTL:    jwtTTL,
	}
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
		ctx := context.WithValue(r.Context(), principalKey, p)
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

// FromContext retrieves the authenticated Principal from the request context.
func FromContext(ctx context.Context) (Principal, bool) {
	p, ok := ctx.Value(principalKey).(Principal)
	return p, ok
}
