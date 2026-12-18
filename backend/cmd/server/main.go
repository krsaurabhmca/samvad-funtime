package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"funtime/backend/internal/api"
	"funtime/backend/internal/auth"
	"funtime/backend/internal/chat"
	"funtime/backend/internal/config"
	"funtime/backend/internal/db"
	"funtime/backend/internal/preview"
	"funtime/backend/internal/push"
	"funtime/backend/internal/storage"
	"funtime/backend/internal/webhook"
	"funtime/backend/internal/ws"
)

func main() {
	cfg := config.Load()

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	database, err := db.Connect(ctx, cfg.DBDSN, cfg.DBAutoCreate)
	if err != nil {
		log.Fatalf("failed to connect to MySQL: %v", err)
	}
	defer database.Close()

	if err := db.Migrate(ctx, database); err != nil {
		log.Fatalf("failed to apply MySQL migrations: %v", err)
	}

	store, err := storage.NewLocalStore(cfg.StorageDir)
	if err != nil {
		log.Fatalf("failed to initialize document store: %v", err)
	}

	authSvc := auth.NewService(database, cfg.JWTSecret, cfg.JWTTTL)
	authSvc.SetAdminIdentifiers(cfg.AdminUsernames)
	authSvc.EnsureInitialAdmin(ctx)
	wsHub := ws.NewHub(database, authSvc)
	whDispatcher := webhook.NewDispatcher(database)
	fcmDispatcher := push.NewFCMDispatcher(database, cfg.FCMCredentialsFile)
	if fcmDispatcher.Enabled() {
		log.Printf("FCM live push notifications enabled (project: %s)", fcmDispatcher.ProjectID())
	} else {
		log.Println("FCM live push notifications disabled (no valid service account JSON)")
	}
	chatSvc := chat.NewService(database, wsHub, whDispatcher)
	chatSvc.SetPushDispatcher(fcmDispatcher)

	router := api.NewRouter(api.Dependencies{
		DB:       database,
		Cfg:      cfg,
		AuthSvc:  authSvc,
		AuthH:    auth.NewHandlers(authSvc),
		ChatH:    chat.NewHandlers(chatSvc),
		StorageH: storage.NewHandlers(database, store, chatSvc, cfg.MaxUploadBytes),
		PreviewH: preview.NewHandler(),
		WSHub:    wsHub,
	})

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           router,
		ReadHeaderTimeout: 10 * time.Second,
	}

	go func() {
		log.Printf("Funtime backend listening on http://localhost:%s (docs: /docs)", cfg.Port)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatalf("http server error: %v", err)
		}
	}()

	<-ctx.Done()
	log.Println("shutting down Funtime backend...")
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		log.Printf("graceful shutdown error: %v", err)
	}
}
