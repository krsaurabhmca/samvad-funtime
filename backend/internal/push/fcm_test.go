package push

import (
	"context"
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"encoding/json"
	"encoding/pem"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
)

func generateTestServiceAccount(t *testing.T, tokenURI string) []byte {
	t.Helper()
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatalf("generate rsa key: %v", err)
	}
	der := x509.MarshalPKCS1PrivateKey(key)
	pemBytes := pem.EncodeToMemory(&pem.Block{Type: "RSA PRIVATE KEY", Bytes: der})

	payload := map[string]string{
		"type":         "service_account",
		"project_id":   "samvad-test",
		"client_email": "firebase-adminsdk@samvad-test.iam.gserviceaccount.com",
		"private_key":  string(pemBytes),
		"token_uri":    tokenURI,
	}
	raw, err := json.Marshal(payload)
	if err != nil {
		t.Fatalf("marshal test service account: %v", err)
	}
	return raw
}

func TestMissingCredentialsSafeDisable(t *testing.T) {
	d := NewFCMDispatcher(nil, "./nonexistent-firebase-sa.json")
	if d.Enabled() {
		t.Fatalf("expected dispatcher with missing file to be disabled")
	}
	d.DispatchData(context.Background(), []uint64{1, 2}, map[string]string{"body": "hi"})
}

func TestOAuthTokenCacheAndFCMSend(t *testing.T) {
	var oauthCalls atomic.Int32
	var fcmCalls atomic.Int32
	var lastAuth string
	var lastPriority string
	var lastBodyText string
	var lastNotifTitle string
	var lastNotifChannel string

	oauthSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		oauthCalls.Add(1)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"access_token":"mock-access-tok","expires_in":3600}`))
	}))
	defer oauthSrv.Close()

	fcmSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		fcmCalls.Add(1)
		lastAuth = r.Header.Get("Authorization")
		var env struct {
			Message struct {
				Token        string `json:"token"`
				Notification struct {
					Title string `json:"title"`
					Body  string `json:"body"`
				} `json:"notification"`
				Android struct {
					Priority     string `json:"priority"`
					Notification struct {
						ChannelID string `json:"channel_id"`
					} `json:"notification"`
				} `json:"android"`
				Data map[string]string `json:"data"`
			} `json:"message"`
		}
		if err := json.NewDecoder(r.Body).Decode(&env); err != nil {
			t.Fatalf("decode fcm body: %v", err)
		}
		lastPriority = env.Message.Android.Priority
		lastBodyText = env.Message.Data["body"]
		lastNotifTitle = env.Message.Notification.Title
		lastNotifChannel = env.Message.Android.Notification.ChannelID
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{"name":"projects/samvad-test/messages/123"}`))
	}))
	defer fcmSrv.Close()

	d, err := newFCMDispatcherFromBytes(nil, generateTestServiceAccount(t, oauthSrv.URL))
	if err != nil {
		t.Fatalf("init test dispatcher: %v", err)
	}
	d.endpointURL = fcmSrv.URL

	// Second call should reuse cached OAuth access token.
	tok1, err := d.getAccessToken(context.Background())
	if err != nil || tok1 != "mock-access-tok" {
		t.Fatalf("getAccessToken #1 failed: %q err=%v", tok1, err)
	}
	tok2, err := d.getAccessToken(context.Background())
	if err != nil || tok2 != "mock-access-tok" {
		t.Fatalf("getAccessToken #2 failed: %q err=%v", tok2, err)
	}
	if got := oauthCalls.Load(); got != 1 {
		t.Fatalf("expected 1 oauth call (cached), got %d", got)
	}

	d.sendSingle(context.Background(), tok1, tokenRow{id: 9, token: "dev-fcm-tok"}, map[string]string{
		"conversation_id":    "42",
		"conversation_title": "Family",
		"sender_name":        "Rahul",
		"body":               "Namaste",
	})

	if fcmCalls.Load() != 1 {
		t.Fatalf("expected 1 fcm call, got %d", fcmCalls.Load())
	}
	if lastAuth != "Bearer mock-access-tok" || lastPriority != "high" || lastBodyText != "Namaste" || lastNotifTitle != "Family • Rahul" || lastNotifChannel != "funtime_messages" {
		t.Fatalf("unexpected fcm request fields: auth=%q priority=%q body=%q title=%q channel=%q", lastAuth, lastPriority, lastBodyText, lastNotifTitle, lastNotifChannel)
	}
}

func TestShouldPruneToken(t *testing.T) {
	if !shouldPruneToken(http.StatusNotFound, `{"error":{"status":"NOT_FOUND"}}`) {
		t.Fatalf("expected 404 to prune token")
	}
	if !shouldPruneToken(http.StatusBadRequest, `{"error":{"details":[{"errorCode":"UNREGISTERED"}]}}`) {
		t.Fatalf("expected UNREGISTERED to prune token")
	}
	if shouldPruneToken(http.StatusInternalServerError, `{"error":{"status":"INTERNAL"}}`) {
		t.Fatalf("did not expect 500 internal error to prune token")
	}
}
