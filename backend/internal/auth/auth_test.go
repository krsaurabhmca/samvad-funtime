package auth

import (
	"testing"
	"time"
)

func TestJWTAndPasswordAndAPIKey(t *testing.T) {
	svc := NewService(nil, "test-secret-key-32-chars-minimum!", time.Hour)

	hash, err := svc.HashPassword("supersecret123")
	if err != nil {
		t.Fatalf("HashPassword error: %v", err)
	}
	if !svc.CheckPassword(hash, "supersecret123") {
		t.Fatal("expected password check to pass")
	}
	if svc.CheckPassword(hash, "wrong") {
		t.Fatal("expected wrong password check to fail")
	}

	tok, err := svc.IssueJWT(42, "alice")
	if err != nil {
		t.Fatalf("IssueJWT error: %v", err)
	}
	p, err := svc.VerifyJWT(tok)
	if err != nil {
		t.Fatalf("VerifyJWT error: %v", err)
	}
	if p.UserID != 42 || p.Username != "alice" || p.AuthType != "jwt" {
		t.Fatalf("unexpected principal: %+v", p)
	}

	raw, prefix, sum, err := GenerateAPIKey()
	if err != nil {
		t.Fatalf("GenerateAPIKey error: %v", err)
	}
	if len(prefix) != 16 || len(sum) != 64 || raw[:8] != "ft_live_" {
		t.Fatalf("unexpected api key format: raw=%q prefix=%q sumLen=%d", raw, prefix, len(sum))
	}
	if HashToken(raw) != sum {
		t.Fatal("HashToken mismatch")
	}
}

func TestNormalizeMobileAndGenerateUsername(t *testing.T) {
	mob, ok := normalizeMobile(" +91 98765-43210 ")
	if !ok || mob != "+919876543210" {
		t.Fatalf("unexpected normalized mobile: %q ok=%v", mob, ok)
	}
	if _, ok := normalizeMobile("123"); ok {
		t.Fatal("expected short mobile to fail validation")
	}

	uname := generateUsername("Alice Johnson!", "+919876543210")
	if !validUsername.MatchString(uname) {
		t.Fatalf("generated username %q does not satisfy validUsername", uname)
	}
}
