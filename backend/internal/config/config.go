package config

import (
	"os"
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
}

// Load reads configuration from .env (if present) and environment variables.
func Load() Config {
	_ = godotenv.Load()

	ttlHours := getInt("JWT_TTL_HOURS", 168)
	maxUploadMB := getInt("MAX_UPLOAD_MB", 50)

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
	}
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
