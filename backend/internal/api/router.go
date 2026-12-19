package api

import (
	"context"
	"database/sql"
	_ "embed"
	"net/http"
	"time"

	"funtime/backend/internal/auth"
	"funtime/backend/internal/chat"
	"funtime/backend/internal/config"
	"funtime/backend/internal/httpx"
	"funtime/backend/internal/preview"
	"funtime/backend/internal/storage"
	"funtime/backend/internal/ws"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"
)

//go:embed openapi.json
var openAPISpec []byte

const docsHTML = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Funtime API Docs</title>
  <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" />
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
  <script>
    window.ui = SwaggerUIBundle({ url: '/openapi.json', dom_id: '#swagger-ui' });
  </script>
</body>
</html>`

// Dependencies bundles handlers needed to mount the HTTP router.
type Dependencies struct {
	DB          *sql.DB
	Cfg         config.Config
	AuthSvc     *auth.Service
	AuthH       *auth.Handlers
	ChatH       *chat.Handlers
	StorageH    *storage.Handlers
	PreviewH    *preview.Handler
	WSHub       *ws.Hub
}

// NewRouter builds the chi HTTP router with CORS, health checks, docs, and /v1 API routes.
func NewRouter(d Dependencies) http.Handler {
	r := chi.NewRouter()
	r.Use(middleware.RequestID)
	r.Use(middleware.RealIP)
	r.Use(middleware.Logger)
	r.Use(middleware.Recoverer)

	r.Use(cors.Handler(cors.Options{
		AllowedOrigins:   d.Cfg.CORSAllowedOrigins,
		AllowedMethods:   []string{"GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"},
		AllowedHeaders:   []string{"Accept", "Authorization", "Content-Type", "X-API-Key"},
		ExposedHeaders:   []string{"Content-Disposition"},
		AllowCredentials: true,
		MaxAge:           300,
	}))

	r.Get("/", func(w http.ResponseWriter, r *http.Request) {
		httpx.WriteJSON(w, http.StatusOK, map[string]any{
			"service": "funtime-api",
			"version": "1.6.3",
			"status":  "running",
			"docs":    "/docs",
			"health":  "/health",
			"openapi": "/openapi.json",
			"web_ui":  "http://localhost:5173",
		})
	})

	r.Get("/health", func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()
		dbOK := d.DB.PingContext(ctx) == nil
		status := http.StatusOK
		if !dbOK {
			status = http.StatusServiceUnavailable
		}
		httpx.WriteJSON(w, status, map[string]any{
			"status":   map[bool]string{true: "ok", false: "degraded"}[dbOK],
			"database": dbOK,
			"version":  "1.6.3",
		})
	})

	r.Get("/openapi.json", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_, _ = w.Write(openAPISpec)
	})

	r.Get("/docs", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = w.Write([]byte(docsHTML))
	})

	r.Route("/v1", func(r chi.Router) {
		// Public auth endpoints
		r.Post("/auth/register", d.AuthH.Register)
		r.Post("/auth/login", d.AuthH.Login)

		// WebSocket endpoint handles auth via ?token= or Authorization / X-API-Key
		r.Get("/ws", d.WSHub.HandleWS)

		// Protected REST endpoints (JWT or X-API-Key)
		r.Group(func(r chi.Router) {
			r.Use(d.AuthSvc.Middleware)

			r.Get("/me", d.AuthH.Me)
			r.Post("/push-tokens", d.AuthH.RegisterPushToken)
			r.Delete("/push-tokens", d.AuthH.DeletePushToken)

			// Existing Chat & Messaging Routes (allowed for all accounts including Employee 'member')
			r.Get("/conversations", d.ChatH.ListConversations)
			r.Get("/conversations/{id}", d.ChatH.GetConversation)

			// Messages & Read Receipts
			r.Get("/conversations/{id}/messages", d.ChatH.ListMessages)
			r.Post("/conversations/{id}/messages", d.ChatH.SendMessage)
			r.Delete("/conversations/{id}/messages", d.ChatH.DeleteBulkMessages)
			r.Post("/conversations/{id}/messages/delete", d.ChatH.DeleteBulkMessages)
			r.Get("/conversations/{id}/search", d.ChatH.SearchMessages)
			r.Post("/conversations/{id}/read", d.ChatH.MarkRead)

			// Single & Bulk Message Actions + Unified Developer Send Endpoint
			r.Post("/send", d.StorageH.SendUnified)
			r.Post("/messages", d.StorageH.SendUnified)
			r.Post("/messages/forward", d.ChatH.ForwardMessages)
			r.Patch("/messages/{id}", d.ChatH.EditMessage)
			r.Delete("/messages/{id}", d.ChatH.DeleteSingleMessage)

			// Media Uploads & Downloads + Link Preview
			r.Post("/documents", d.StorageH.UploadDocument)
			r.Get("/documents/{id}", d.StorageH.DownloadDocument)
			r.Get("/link-preview", d.PreviewH.GetPreview)

			// Full Account Features (blocked for Employee 'member' accounts)
			r.Group(func(r chi.Router) {
				r.Use(d.AuthSvc.RequireNonMember)

				r.Get("/users", d.AuthH.SearchUsers)
				r.Get("/contacts", d.AuthH.ListContacts)
				r.Post("/conversations/direct", d.ChatH.CreateOrGetDirect)

				r.Patch("/me", d.AuthH.UpdateProfile)
				r.Put("/me", d.AuthH.UpdateProfile)
				r.Post("/me/avatar", d.StorageH.UploadAvatar)
				r.Post("/me/password", d.AuthH.ChangePassword)

				// Developer API Keys & Webhooks
				r.Get("/api-keys", d.AuthH.ListAPIKeys)
				r.Post("/api-keys", d.AuthH.CreateAPIKey)
				r.Delete("/api-keys/{id}", d.AuthH.RevokeAPIKey)

				r.Get("/webhooks", d.AuthH.ListWebhooks)
				r.Post("/webhooks", d.AuthH.CreateWebhook)
				r.Delete("/webhooks/{id}", d.AuthH.DeleteWebhook)

				// Group, Broadcast & Conversation Management
				r.Post("/conversations/group", d.ChatH.CreateGroup)
				r.Post("/conversations/broadcast", d.ChatH.CreateBroadcast)
				r.Patch("/conversations/{id}", d.ChatH.UpdateConversation)
				r.Put("/conversations/{id}", d.ChatH.UpdateConversation)
				r.Delete("/conversations/{id}", d.ChatH.DeleteConversation)
				r.Post("/conversations/{id}/pin", d.ChatH.PinConversation)
				r.Post("/conversations/{id}/avatar", d.StorageH.UploadConversationAvatar)
				r.Post("/conversations/{id}/members", d.ChatH.AddGroupMember)
				r.Patch("/conversations/{id}/members/{userId}", d.ChatH.UpdateGroupMemberRole)
				r.Delete("/conversations/{id}/members/{userId}", d.ChatH.RemoveGroupMember)

				// 24h Statuses
				r.Get("/statuses", d.ChatH.ListStatuses)
				r.Post("/statuses", d.ChatH.CreateStatus)
				r.Post("/statuses/media", d.StorageH.UploadStatusMedia)
				r.Post("/statuses/{id}/view", d.ChatH.ViewStatus)
				r.Get("/statuses/{id}/views", d.ChatH.GetStatusViewers)
				r.Delete("/statuses/{id}", d.ChatH.DeleteStatus)

				// Vault Listing
				r.Get("/conversations/{id}/documents", d.StorageH.ListConversationDocuments)
			})

			// Admin Managed Members
			r.Route("/admin", func(r chi.Router) {
				r.Use(d.AuthSvc.RequireAdmin)
				r.Get("/members", d.AuthH.ListManagedMembers)
				r.Post("/members", d.AuthH.CreateManagedMember)
				r.Patch("/members/{id}", d.AuthH.UpdateManagedMember)
				r.Delete("/members/{id}", d.AuthH.DeleteManagedMember)
			})
		})
	})

	return r
}
