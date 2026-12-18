package push

import (
	"bytes"
	"context"
	"crypto/rsa"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

const fcmScope = "https://www.googleapis.com/auth/firebase.messaging"

type serviceAccount struct {
	ProjectID   string `json:"project_id"`
	PrivateKey  string `json:"private_key"`
	ClientEmail string `json:"client_email"`
	TokenURI    string `json:"token_uri"`
}

type tokenRow struct {
	id    uint64
	token string
}

// FCMDispatcher sends high-priority data-only Firebase Cloud Messaging v1 pushes.
type FCMDispatcher struct {
	db          *sql.DB
	projectID   string
	clientEmail string
	privateKey  *rsa.PrivateKey
	tokenURL    string
	endpointURL string
	httpClient  *http.Client

	mu          sync.Mutex
	accessToken string
	expiresAt   time.Time
}

// NewFCMDispatcher loads a Firebase Admin service account JSON file.
// If credentialsPath is empty or missing, it returns a disabled dispatcher safely.
func NewFCMDispatcher(database *sql.DB, credentialsPath string) *FCMDispatcher {
	path := strings.TrimSpace(credentialsPath)
	if path == "" {
		return &FCMDispatcher{db: database}
	}

	raw, err := os.ReadFile(path)
	if err != nil {
		if !errors.Is(err, os.ErrNotExist) {
			log.Printf("push: unable to read FCM credentials %q: %v", path, err)
		}
		return &FCMDispatcher{db: database}
	}

	d, err := newFCMDispatcherFromBytes(database, raw)
	if err != nil {
		log.Printf("push: invalid FCM credentials %q: %v", path, err)
		return &FCMDispatcher{db: database}
	}
	return d
}

func newFCMDispatcherFromBytes(database *sql.DB, raw []byte) (*FCMDispatcher, error) {
	var sa serviceAccount
	if err := json.Unmarshal(raw, &sa); err != nil {
		return nil, err
	}
	if strings.TrimSpace(sa.ProjectID) == "" || strings.TrimSpace(sa.ClientEmail) == "" || strings.TrimSpace(sa.PrivateKey) == "" {
		return nil, errors.New("missing project_id, client_email, or private_key")
	}
	key, err := jwt.ParseRSAPrivateKeyFromPEM([]byte(sa.PrivateKey))
	if err != nil {
		return nil, fmt.Errorf("parse private_key: %w", err)
	}
	tokenURI := strings.TrimSpace(sa.TokenURI)
	if tokenURI == "" {
		tokenURI = "https://oauth2.googleapis.com/token"
	}
	return &FCMDispatcher{
		db:          database,
		projectID:   sa.ProjectID,
		clientEmail: sa.ClientEmail,
		privateKey:  key,
		tokenURL:    tokenURI,
		endpointURL: fmt.Sprintf("https://fcm.googleapis.com/v1/projects/%s/messages:send", sa.ProjectID),
		httpClient:  &http.Client{Timeout: 10 * time.Second},
	}, nil
}

// Enabled reports whether FCM credentials were loaded successfully.
func (d *FCMDispatcher) Enabled() bool {
	return d != nil && d.privateKey != nil && d.projectID != ""
}

// ProjectID returns the configured Firebase project ID, if enabled.
func (d *FCMDispatcher) ProjectID() string {
	if d == nil {
		return ""
	}
	return d.projectID
}

// DispatchData looks up active device push tokens for userIDs and sends FCM v1 pushes asynchronously.
func (d *FCMDispatcher) DispatchData(ctx context.Context, userIDs []uint64, data map[string]string) {
	if !d.Enabled() || d.db == nil || len(userIDs) == 0 || len(data) == 0 {
		return
	}

	tokens := d.lookupTokens(ctx, userIDs)
	if len(tokens) == 0 {
		log.Printf("push: skipped (no registered device tokens for recipients=%v)", userIDs)
		return
	}

	// Clone map so callers cannot race after returning.
	payloadData := make(map[string]string, len(data))
	for k, v := range data {
		payloadData[k] = v
	}

	go d.deliverBatch(tokens, payloadData)
}

func (d *FCMDispatcher) lookupTokens(ctx context.Context, userIDs []uint64) []tokenRow {
	seen := make(map[uint64]struct{}, len(userIDs))
	args := make([]any, 0, len(userIDs))
	placeholders := make([]string, 0, len(userIDs))
	for _, uid := range userIDs {
		if uid == 0 {
			continue
		}
		if _, ok := seen[uid]; ok {
			continue
		}
		seen[uid] = struct{}{}
		args = append(args, uid)
		placeholders = append(placeholders, "?")
	}
	if len(args) == 0 {
		return nil
	}

	query := "SELECT id, token FROM push_tokens WHERE user_id IN (" + strings.Join(placeholders, ",") + ")"
	rows, err := d.db.QueryContext(ctx, query, args...)
	if err != nil {
		log.Printf("push: lookup tokens failed: %v", err)
		return nil
	}
	defer rows.Close()

	var out []tokenRow
	for rows.Next() {
		var r tokenRow
		if err := rows.Scan(&r.id, &r.token); err == nil && r.token != "" {
			out = append(out, r)
		}
	}
	return out
}

func (d *FCMDispatcher) deliverBatch(tokens []tokenRow, data map[string]string) {
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()

	accessToken, err := d.getAccessToken(ctx)
	if err != nil {
		log.Printf("push: oauth2 token error: %v", err)
		return
	}

	sem := make(chan struct{}, 8)
	var wg sync.WaitGroup
	for _, row := range tokens {
		wg.Add(1)
		go func(tr tokenRow) {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()

			d.sendSingle(ctx, accessToken, tr, data)
		}(row)
	}
	wg.Wait()
}

func buildNotificationTitleBody(data map[string]string) (string, string) {
	sender := strings.TrimSpace(data["sender_name"])
	if sender == "" {
		sender = strings.TrimSpace(data["sender_username"])
	}
	if sender == "" {
		sender = "Funtime"
	}
	convTitle := strings.TrimSpace(data["conversation_title"])
	title := sender
	if convTitle != "" && convTitle != sender {
		title = convTitle + " • " + sender
	}
	body := strings.TrimSpace(data["body"])
	if body == "" {
		body = "New message"
	}
	return title, body
}

func (d *FCMDispatcher) sendSingle(ctx context.Context, accessToken string, tr tokenRow, data map[string]string) {
	title, body := buildNotificationTitleBody(data)
	androidNotif := map[string]any{
		"channel_id": "funtime_messages",
		"sound":      "default",
	}
	if cid := strings.TrimSpace(data["conversation_id"]); cid != "" {
		androidNotif["tag"] = "conv_" + cid
	}

	envelope := map[string]any{
		"message": map[string]any{
			"token": tr.token,
			"notification": map[string]any{
				"title": title,
				"body":  body,
			},
			"android": map[string]any{
				"priority":     "high",
				"notification": androidNotif,
			},
			"data": data,
		},
	}
	bodyBytes, err := json.Marshal(envelope)
	if err != nil {
		return
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, d.endpointURL, bytes.NewReader(bodyBytes))
	if err != nil {
		return
	}
	req.Header.Set("Authorization", "Bearer "+accessToken)
	req.Header.Set("Content-Type", "application/json")

	resp, err := d.httpClient.Do(req)
	if err != nil {
		log.Printf("push: fcm request error (token_id=%d): %v", tr.id, err)
		return
	}
	defer resp.Body.Close()

	if resp.StatusCode >= 200 && resp.StatusCode < 300 {
		log.Printf("push: delivered fcm token_id=%d status=%d", tr.id, resp.StatusCode)
		return
	}

	rawErr, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
	errStr := string(rawErr)

	if resp.StatusCode == http.StatusUnauthorized {
		d.invalidateAccessToken()
	}

	if shouldPruneToken(resp.StatusCode, errStr) && d.db != nil {
		if _, delErr := d.db.ExecContext(context.Background(), `DELETE FROM push_tokens WHERE id = ?`, tr.id); delErr != nil {
			log.Printf("push: failed to prune invalid token %d: %v", tr.id, delErr)
		}
		return
	}

	log.Printf("push: fcm error status=%d token_id=%d body=%s", resp.StatusCode, tr.id, strings.TrimSpace(errStr))
}

func shouldPruneToken(status int, body string) bool {
	if status == http.StatusNotFound {
		return true
	}
	upper := strings.ToUpper(body)
	if strings.Contains(upper, "UNREGISTERED") {
		return true
	}
	if status == http.StatusBadRequest && strings.Contains(upper, "REGISTRATION TOKEN") {
		return true
	}
	return false
}

func (d *FCMDispatcher) invalidateAccessToken() {
	d.mu.Lock()
	d.accessToken = ""
	d.expiresAt = time.Time{}
	d.mu.Unlock()
}

func (d *FCMDispatcher) getAccessToken(ctx context.Context) (string, error) {
	d.mu.Lock()
	if d.accessToken != "" && time.Now().Add(5*time.Minute).Before(d.expiresAt) {
		tok := d.accessToken
		d.mu.Unlock()
		return tok, nil
	}
	d.mu.Unlock()

	now := time.Now()
	claims := jwt.MapClaims{
		"iss":   d.clientEmail,
		"scope": fcmScope,
		"aud":   d.tokenURL,
		"iat":   now.Unix(),
		"exp":   now.Add(55 * time.Minute).Unix(),
	}
	assertion, err := jwt.NewWithClaims(jwt.SigningMethodRS256, claims).SignedString(d.privateKey)
	if err != nil {
		return "", fmt.Errorf("sign jwt assertion: %w", err)
	}

	form := url.Values{}
	form.Set("grant_type", "urn:ietf:params:oauth:grant-type:jwt-bearer")
	form.Set("assertion", assertion)

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, d.tokenURL, strings.NewReader(form.Encode()))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")

	resp, err := d.httpClient.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()

	raw, err := io.ReadAll(io.LimitReader(resp.Body, 16384))
	if err != nil {
		return "", err
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", fmt.Errorf("oauth status %d: %s", resp.StatusCode, strings.TrimSpace(string(raw)))
	}

	var parsed struct {
		AccessToken string `json:"access_token"`
		ExpiresIn   int64  `json:"expires_in"`
	}
	if err := json.Unmarshal(raw, &parsed); err != nil {
		return "", fmt.Errorf("decode oauth response: %w", err)
	}
	if parsed.AccessToken == "" {
		return "", errors.New("empty access_token in oauth response")
	}
	if parsed.ExpiresIn <= 0 {
		parsed.ExpiresIn = 3600
	}

	d.mu.Lock()
	d.accessToken = parsed.AccessToken
	d.expiresAt = now.Add(time.Duration(parsed.ExpiresIn) * time.Second)
	d.mu.Unlock()

	return parsed.AccessToken, nil
}
