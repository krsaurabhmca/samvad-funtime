package storage

import (
	"bytes"
	"context"
	"errors"
	"testing"
)

func TestLocalStoreSaveDeduplicateAndGuards(t *testing.T) {
	dir := t.TempDir()
	store, err := NewLocalStore(dir)
	if err != nil {
		t.Fatalf("NewLocalStore error: %v", err)
	}

	ctx := context.Background()
	payload := []byte("hello funtime document content")

	key1, sha1, size1, err := store.Save(ctx, bytes.NewReader(payload), 1024)
	if err != nil {
		t.Fatalf("Save 1 error: %v", err)
	}
	key2, sha2, size2, err := store.Save(ctx, bytes.NewReader(payload), 1024)
	if err != nil {
		t.Fatalf("Save 2 error: %v", err)
	}
	if key1 != key2 || sha1 != sha2 || size1 != uint64(len(payload)) || size2 != size1 {
		t.Fatalf("expected deduplicated save, got (%s,%s,%d) vs (%s,%s,%d)", key1, sha1, size1, key2, sha2, size2)
	}

	_, _, _, err = store.Save(ctx, bytes.NewReader(payload), 5)
	if !errors.Is(err, ErrFileTooLarge) {
		t.Fatalf("expected ErrFileTooLarge, got %v", err)
	}

	if _, _, err := store.Open(ctx, "../escape.txt"); err == nil {
		t.Fatal("expected path traversal rejection")
	}

	f, info, err := store.Open(ctx, key1)
	if err != nil {
		t.Fatalf("Open error: %v", err)
	}
	_ = f.Close()
	if info.Size() != int64(len(payload)) {
		t.Fatalf("unexpected size: %d", info.Size())
	}
}

func TestUnifiedSendHelpers(t *testing.T) {
	if got := messageTypeFromMime("image/png"); got != "image" {
		t.Fatalf("expected image, got %q", got)
	}
	if got := messageTypeFromMime("audio/mp4"); got != "audio" {
		t.Fatalf("expected audio, got %q", got)
	}
	if got := messageTypeFromMime("application/pdf"); got != "document" {
		t.Fatalf("expected document, got %q", got)
	}
	if got := firstNonEmpty("", "   ", "hello", "world"); got != "hello" {
		t.Fatalf("unexpected firstNonEmpty: %q", got)
	}
}
