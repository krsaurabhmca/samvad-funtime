package config

import (
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/joho/godotenv"
)

// Config holds runtime settings for the Funtime backend.
type Config struct {
	Port               string
	Env                string
	DBDSN              string
	DBAutoCreate       bool
	JWTSecret          string
	JWTTTL             time.Duration
	StorageDir         string
	MaxUploadBytes     int64
	CORSAllowedOrigins []string
	FCMCredentialsFile string
	AdminUsernames     []string
}

// Load reads configuration from .env (if present) and environment variables.
func Load() Config {
	if _, err := os.Stat(".env"); err == nil {
		_ = godotenv.Load(".env")
	} else if exe, exeErr := os.Executable(); exeErr == nil {
		exeEnv := filepath.Join(filepath.Dir(exe), ".env")
		if _, statErr := os.Stat(exeEnv); statErr == nil {
			_ = godotenv.Load(exeEnv)
		}
	}

	ttlHours := getInt("JWT_TTL_HOURS", 168)
	maxUploadMB := getInt("MAX_UPLOAD_MB", 50)
	fcmCreds := resolvePath(getEnv("FCM_CREDENTIALS_FILE", "./firebase-service-account.json"))

	return Config{
		Port:               getEnv("APP_PORT", "8080"),
		Env:                getEnv("APP_ENV", "development"),
		DBDSN:              getEnv("DB_DSN", "root:@tcp(127.0.0.1:3306)/funtime?charset=utf8mb4&parseTime=True&loc=Local&multiStatements=true"),
		DBAutoCreate:       getBool("DB_AUTO_CREATE", true),
		JWTSecret:          getEnv("JWT_SECRET", "funtime-dev-secret-change-in-production-32chars"),
		JWTTTL:             time.Duration(ttlHours) * time.Hour,
		StorageDir:         getEnv("STORAGE_DIR", "./storage_data"),
		MaxUploadBytes:     int64(maxUploadMB) * 1024 * 1024,
		CORSAllowedOrigins: splitCSV(getEnv("CORS_ALLOWED_ORIGINS", "http://localhost:5173,http://localhost:3000,http://localhost:8081")),
		FCMCredentialsFile: fcmCreds,
		AdminUsernames:     splitCSV(getEnv("ADMIN_USERNAMES", "")),
	}
}

// resolvePath resolves a relative path against the executable directory if not found in cwd.
func resolvePath(p string) string {
	trimmed := strings.TrimSpace(p)
	if trimmed == "" || filepath.IsAbs(trimmed) {
		return trimmed
	}
	if _, err := os.Stat(trimmed); err == nil {
		return trimmed
	}
	if exe, err := os.Executable(); err == nil {
		candidate := filepath.Join(filepath.Dir(exe), trimmed)
		if _, statErr := os.Stat(candidate); statErr == nil {
			return candidate
		}
	}
	return trimmed
}

func getEnv(key, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return fallback
}

func getInt(key string, fallback int) int {
	v := strings.TrimSpace(os.Getenv(key))
	if v == "" {
		return fallback
	}
	n, err := strconv.Atoi(v)
	if err != nil || n <= 0 {
		return fallback
	}
	return n
}

func getBool(key string, fallback bool) bool {
	v := strings.TrimSpace(strings.ToLower(os.Getenv(key)))
	switch v {
	case "1", "true", "yes":
		return true
	case "0", "false", "no":
		return false
	default:
		return fallback
	}
}

func splitCSV(v string) []string {
	parts := strings.Split(v, ",")
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		if trimmed := strings.TrimSpace(p); trimmed != "" {
			out = append(out, trimmed)
		}
	}
	return out
}
