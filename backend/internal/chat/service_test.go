package chat

import "testing"

func TestDirectKeyIsSymmetric(t *testing.T) {
	if DirectKey(5, 12) != "5:12" {
		t.Fatalf("unexpected DirectKey(5,12): %s", DirectKey(5, 12))
	}
	if DirectKey(12, 5) != "5:12" {
		t.Fatalf("unexpected DirectKey(12,5): %s", DirectKey(12, 5))
	}
}
