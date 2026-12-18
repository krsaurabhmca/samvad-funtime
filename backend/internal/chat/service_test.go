package chat

import (
	"testing"
	"time"
)

func TestDirectKeyIsSymmetric(t *testing.T) {
	if DirectKey(5, 12) != "5:12" {
		t.Fatalf("unexpected DirectKey(5,12): %s", DirectKey(5, 12))
	}
	if DirectKey(12, 5) != "5:12" {
		t.Fatalf("unexpected DirectKey(12,5): %s", DirectKey(12, 5))
	}
}

func TestWithin10MinActionWindow(t *testing.T) {
	now := time.Now()
	if !withinActionWindow(now.Add(-9*time.Minute-50*time.Second), now) {
		t.Fatalf("expected 9m50s old message to be within 10m window")
	}
	if withinActionWindow(now.Add(-10*time.Minute-1*time.Second), now) {
		t.Fatalf("expected 10m01s old message to be expired")
	}
}
