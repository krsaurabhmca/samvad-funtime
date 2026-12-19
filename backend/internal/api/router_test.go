package api

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"funtime/backend/internal/auth"
	"funtime/backend/internal/chat"
	"funtime/backend/internal/config"
	"funtime/backend/internal/preview"
	"funtime/backend/internal/storage"
	"funtime/backend/internal/ws"
)

func TestRoutesDoNotReturnMethodNotAllowed(t *testing.T) {
	cfg := config.Load()
	authSvc := auth.NewService(nil, "test-secret-32-chars-minimum-1234", time.Hour)
	chatSvc := chat.NewService(nil, nil, nil)
	router := NewRouter(Dependencies{
		Cfg:      cfg,
		AuthSvc:  authSvc,
		AuthH:    auth.NewHandlers(authSvc),
		ChatH:    chat.NewHandlers(chatSvc),
		StorageH: storage.NewHandlers(nil, nil, chatSvc, 1024),
		PreviewH: preview.NewHandler(),
		WSHub:    ws.NewHub(nil, authSvc),
	})

	tok, err := authSvc.IssueJWT(1, "alice")
	if err != nil {
		t.Fatalf("IssueJWT failed: %v", err)
	}

	checks := []struct {
		method string
		path   string
	}{
		{http.MethodGet, "/"},
		{http.MethodPatch, "/v1/me"},
		{http.MethodPut, "/v1/me"},
		{http.MethodPost, "/v1/me/avatar"},
		{http.MethodPost, "/v1/me/password"},
		{http.MethodPost, "/v1/documents"},
		{http.MethodGet, "/v1/link-preview"},
		{http.MethodPatch, "/v1/messages/1"},
		{http.MethodDelete, "/v1/messages/1"},
		{http.MethodPost, "/v1/send"},
		{http.MethodPost, "/v1/messages"},
		{http.MethodPost, "/v1/messages/forward"},
		{http.MethodDelete, "/v1/conversations/1/messages"},
		{http.MethodPost, "/v1/conversations/1/messages/delete"},
	}

	for _, tc := range checks {
		req := httptest.NewRequest(tc.method, tc.path, nil)
		req.Header.Set("Authorization", "Bearer "+tok)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		if rec.Code == http.StatusMethodNotAllowed || rec.Code == http.StatusNotFound {
			t.Fatalf("%s %s returned unexpected status %d", tc.method, tc.path, rec.Code)
		}
	}
}
