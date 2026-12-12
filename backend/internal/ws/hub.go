package ws

import (
	"context"
	"database/sql"
	"encoding/json"
	"log"
	"net/http"
	"sync"
	"time"

	"funtime/backend/internal/auth"
	"funtime/backend/internal/httpx"

	"github.com/coder/websocket"
)

// OutboundEvent is the JSON envelope pushed to connected WebSocket clients.
type OutboundEvent struct {
	Type    string    `json:"type"`
	Payload any       `json:"payload"`
	SentAt  time.Time `json:"sent_at"`
}

type inboundEvent struct {
	Type           string `json:"type"`
	ConversationID uint64 `json:"conversation_id"`
	MessageID      uint64 `json:"message_id"`
}

type clientConn struct {
	userID uint64
	conn   *websocket.Conn
	send   chan []byte
}

// Hub manages active WebSocket connections across Web and Android clients.
type Hub struct {
	db      *sql.DB
	authSvc *auth.Service

	mu      sync.RWMutex
	clients map[uint64]map[*clientConn]struct{}
}

// NewHub constructs a WebSocket Hub.
func NewHub(database *sql.DB, authSvc *auth.Service) *Hub {
	return &Hub{
		db:      database,
		authSvc: authSvc,
		clients: make(map[uint64]map[*clientConn]struct{}),
	}
}

// IsOnline reports whether a user currently has at least one active WebSocket connection.
func (h *Hub) IsOnline(userID uint64) bool {
	h.mu.RLock()
	defer h.mu.RUnlock()
	return len(h.clients[userID]) > 0
}

// BroadcastToUsers sends an event envelope to all connected sessions of the given users.
func (h *Hub) BroadcastToUsers(userIDs []uint64, eventType string, payload any) {
	raw, err := json.Marshal(OutboundEvent{
		Type:    eventType,
		Payload: payload,
		SentAt:  time.Now().UTC(),
	})
	if err != nil {
		return
	}

	h.mu.RLock()
	targets := make([]*clientConn, 0, len(userIDs))
	for _, uid := range userIDs {
		for c := range h.clients[uid] {
			targets = append(targets, c)
		}
	}
	h.mu.RUnlock()

	for _, c := range targets {
		select {
		case c.send <- raw:
		default:
			// Drop slow client frames rather than blocking the broadcast loop.
		}
	}
}

// HandleWS upgrades an authenticated HTTP request to a real-time WebSocket connection.
func (h *Hub) HandleWS(w http.ResponseWriter, r *http.Request) {
	p, err := h.authSvc.AuthenticateRequest(r)
	if err != nil {
		httpx.WriteError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	conn, err := websocket.Accept(w, r, &websocket.AcceptOptions{
		InsecureSkipVerify: true, // CORS is enforced for HTTP; native Android & Dev Web connect cleanly.
	})
	if err != nil {
		return
	}
	defer conn.Close(websocket.StatusNormalClosure, "closed")

	c := &clientConn{
		userID: p.UserID,
		conn:   conn,
		send:   make(chan []byte, 64),
	}

	becameOnline := h.register(c)
	if becameOnline {
		h.broadcastPresence(r.Context(), p.UserID, true)
	}
	defer func() {
		becameOffline := h.unregister(c)
		if becameOffline {
			ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
			_, _ = h.db.ExecContext(ctx, "UPDATE users SET last_seen_at = CURRENT_TIMESTAMP(3) WHERE id = ?", p.UserID)
			h.broadcastPresence(ctx, p.UserID, false)
			cancel()
		}
	}()

	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()

	// Writer goroutine
	go func() {
		for {
			select {
			case <-ctx.Done():
				return
			case msg, ok := <-c.send:
				if !ok {
					return
				}
				wCtx, wCancel := context.WithTimeout(ctx, 10*time.Second)
				err := conn.Write(wCtx, websocket.MessageText, msg)
				wCancel()
				if err != nil {
					cancel()
					return
				}
			}
		}
	}()

	// Initial hello frame
	if hello, err := json.Marshal(OutboundEvent{
		Type:    "ws.ready",
		Payload: map[string]any{"user_id": p.UserID, "username": p.Username},
		SentAt:  time.Now().UTC(),
	}); err == nil {
		c.send <- hello
	}

	// Reader loop
	for {
		_, data, err := conn.Read(ctx)
		if err != nil {
			break
		}
		var ev inboundEvent
		if err := json.Unmarshal(data, &ev); err != nil {
			continue
		}
		h.handleInbound(ctx, p.UserID, ev)
	}
}

func (h *Hub) handleInbound(ctx context.Context, userID uint64, ev inboundEvent) {
	switch ev.Type {
	case "ping":
		h.BroadcastToUsers([]uint64{userID}, "pong", map[string]any{"ok": true})
	case "typing.start", "typing.stop":
		if ev.ConversationID == 0 {
			return
		}
		if !h.isConversationMember(ctx, userID, ev.ConversationID) {
			return
		}
		peers := h.conversationPeers(ctx, ev.ConversationID, userID)
		h.BroadcastToUsers(peers, ev.Type, map[string]any{
			"conversation_id": ev.ConversationID,
			"user_id":         userID,
		})
	case "message.read":
		if ev.ConversationID == 0 || ev.MessageID == 0 {
			return
		}
		if !h.isConversationMember(ctx, userID, ev.ConversationID) {
			return
		}
		_, err := h.db.ExecContext(
			ctx,
			`UPDATE conversation_members
			 SET last_read_message_id = GREATEST(last_read_message_id, ?)
			 WHERE conversation_id = ? AND user_id = ?`,
			ev.MessageID, ev.ConversationID, userID,
		)
		if err != nil {
			log.Printf("ws mark read failed: %v", err)
			return
		}
		peers := h.conversationPeers(ctx, ev.ConversationID, 0)
		h.BroadcastToUsers(peers, "message.read", map[string]any{
			"conversation_id": ev.ConversationID,
			"user_id":         userID,
			"message_id":      ev.MessageID,
		})
	}
}

func (h *Hub) register(c *clientConn) bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	conns := h.clients[c.userID]
	wasEmpty := len(conns) == 0
	if conns == nil {
		conns = make(map[*clientConn]struct{})
		h.clients[c.userID] = conns
	}
	conns[c] = struct{}{}
	return wasEmpty
}

func (h *Hub) unregister(c *clientConn) bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	conns := h.clients[c.userID]
	if conns == nil {
		return false
	}
	delete(conns, c)
	close(c.send)
	if len(conns) == 0 {
		delete(h.clients, c.userID)
		return true
	}
	return false
}

func (h *Hub) broadcastPresence(ctx context.Context, userID uint64, online bool) {
	rows, err := h.db.QueryContext(
		ctx,
		`SELECT DISTINCT cm2.user_id
		 FROM conversation_members cm1
		 JOIN conversation_members cm2 ON cm2.conversation_id = cm1.conversation_id
		 WHERE cm1.user_id = ? AND cm2.user_id != ?`,
		userID, userID,
	)
	if err != nil {
		return
	}
	defer rows.Close()

	peers := make([]uint64, 0)
	for rows.Next() {
		var id uint64
		if err := rows.Scan(&id); err == nil {
			peers = append(peers, id)
		}
	}
	if len(peers) == 0 {
		return
	}
	evType := "user.offline"
	if online {
		evType = "user.online"
	}
	h.BroadcastToUsers(peers, evType, map[string]any{
		"user_id": userID,
		"online":  online,
	})
}

func (h *Hub) isConversationMember(ctx context.Context, userID, convID uint64) bool {
	var count int
	err := h.db.QueryRowContext(
		ctx,
		"SELECT COUNT(*) FROM conversation_members WHERE conversation_id = ? AND user_id = ?",
		convID, userID,
	).Scan(&count)
	return err == nil && count > 0
}

func (h *Hub) conversationPeers(ctx context.Context, convID, excludeUserID uint64) []uint64 {
	rows, err := h.db.QueryContext(
		ctx,
		"SELECT user_id FROM conversation_members WHERE conversation_id = ?",
		convID,
	)
	if err != nil {
		return nil
	}
	defer rows.Close()

	ids := make([]uint64, 0)
	for rows.Next() {
		var id uint64
		if err := rows.Scan(&id); err == nil && id != excludeUserID {
			ids = append(ids, id)
		}
	}
	return ids
}
