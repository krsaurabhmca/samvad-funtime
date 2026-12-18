package auth

import (
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"funtime/backend/internal/httpx"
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

func TestDecodeAdminMemberPayloads(t *testing.T) {
	cases := []string{
		`{"display_name":"Emp One","username":"emp1","password":"secret","role":"member"}`,
		`{"display_name":"Emp Two","username":"emp2","password":"secret","mobile":"9876543210","role":"admin"}`,
	}
	for _, body := range cases {
		req := httptest.NewRequest("POST", "/v1/admin/members", strings.NewReader(body))
		var dst adminCreateMemberReq
		if err := httpx.DecodeJSON(req, &dst); err != nil {
			t.Fatalf("DecodeJSON(%s) failed: %v", body, err)
		}
	}
}
