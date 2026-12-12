package webhook

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"strings"
	"time"
)

// Dispatcher asynchronously delivers HMAC-signed webhook payloads to registered endpoints.
type Dispatcher struct {
	db     *sql.DB
	client *http.Client
}

// NewDispatcher creates a webhook Dispatcher with a bounded HTTP timeout.
func NewDispatcher(database *sql.DB) *Dispatcher {
	return &Dispatcher{
		db:     database,
		client: &http.Client{Timeout: 5 * time.Second},
	}
}

type target struct {
	URL    string
	Secret string
	Events string
}

// Dispatch loads active webhooks owned by userIDs and sends the event in the background.
func (d *Dispatcher) Dispatch(ctx context.Context, userIDs []uint64, eventType string, payload any) {
	if len(userIDs) == 0 {
		return
	}

	placeholders := strings.Repeat("?,", len(userIDs))
	placeholders = placeholders[:len(placeholders)-1]
	args := make([]any, 0, len(userIDs))
	for _, id := range userIDs {
		args = append(args, id)
	}

	query := "SELECT url, secret, events FROM webhooks WHERE active = 1 AND user_id IN (" + placeholders + ")"
	rows, err := d.db.QueryContext(ctx, query, args...)
	if err != nil {
		return
	}
	defer rows.Close()

	targets := make([]target, 0)
	for rows.Next() {
		var t target
		if err := rows.Scan(&t.URL, &t.Secret, &t.Events); err == nil {
			if eventMatches(t.Events, eventType) {
				targets = append(targets, t)
			}
		}
	}
	if len(targets) == 0 {
		return
	}

	body, err := json.Marshal(map[string]any{
		"event":   eventType,
		"sent_at": time.Now().UTC(),
		"data":    payload,
	})
	if err != nil {
		return
	}

	for _, t := range targets {
		go d.deliver(t, eventType, body)
	}
}

func (d *Dispatcher) deliver(t target, eventType string, body []byte) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, t.URL, bytes.NewReader(body))
	if err != nil {
		return
	}

	mac := hmac.New(sha256.New, []byte(t.Secret))
	mac.Write(body)
	sig := "sha256=" + hex.EncodeToString(mac.Sum(nil))

	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Funtime-Event", eventType)
	req.Header.Set("X-Funtime-Signature", sig)

	resp, err := d.client.Do(req)
	if err == nil {
		_ = resp.Body.Close()
	}
}

func eventMatches(subscribedCSV, eventType string) bool {
	if strings.TrimSpace(subscribedCSV) == "*" {
		return true
	}
	for _, item := range strings.Split(subscribedCSV, ",") {
		if strings.TrimSpace(item) == eventType {
			return true
		}
	}
	return false
}
