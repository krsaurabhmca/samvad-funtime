package storage

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
)

var ErrFileTooLarge = errors.New("file exceeds maximum allowed upload size")

// Store defines content-addressed object storage operations.
type Store interface {
	Save(ctx context.Context, r io.Reader, maxBytes int64) (storageKey string, shaHex string, sizeBytes uint64, err error)
	Open(ctx context.Context, storageKey string) (*os.File, os.FileInfo, error)
}

// LocalStore persists uploaded documents on local disk using SHA-256 deduplication.
type LocalStore struct {
	rootDir string
}

// NewLocalStore initializes a LocalStore rooted at rootDir.
func NewLocalStore(rootDir string) (*LocalStore, error) {
	abs, err := filepath.Abs(rootDir)
	if err != nil {
		return nil, err
	}
	if err := os.MkdirAll(abs, 0o755); err != nil {
		return nil, err
	}
	return &LocalStore{rootDir: abs}, nil
}

// Save streams content into a temporary file, computes SHA-256, and moves it to its deduplicated path.
func (s *LocalStore) Save(_ context.Context, r io.Reader, maxBytes int64) (string, string, uint64, error) {
	tmpDir := filepath.Join(s.rootDir, "_tmp")
	if err := os.MkdirAll(tmpDir, 0o755); err != nil {
		return "", "", 0, err
	}

	tmpFile, err := os.CreateTemp(tmpDir, "upload-*")
	if err != nil {
		return "", "", 0, err
	}
	tmpPath := tmpFile.Name()
	cleanupTmp := true
	defer func() {
		_ = tmpFile.Close()
		if cleanupTmp {
			_ = os.Remove(tmpPath)
		}
	}()

	hasher := sha256.New()
	limited := io.LimitReader(r, maxBytes+1)
	written, err := io.Copy(io.MultiWriter(tmpFile, hasher), limited)
	if err != nil {
		return "", "", 0, err
	}
	if written > maxBytes {
		return "", "", 0, ErrFileTooLarge
	}
	if err := tmpFile.Close(); err != nil {
		return "", "", 0, err
	}

	shaHex := hex.EncodeToString(hasher.Sum(nil))
	storageKey := fmt.Sprintf("%s/%s/%s", shaHex[0:2], shaHex[2:4], shaHex)
	destPath := filepath.Join(s.rootDir, filepath.FromSlash(storageKey))

	if err := os.MkdirAll(filepath.Dir(destPath), 0o755); err != nil {
		return "", "", 0, err
	}

	if _, statErr := os.Stat(destPath); errors.Is(statErr, os.ErrNotExist) {
		if err := os.Rename(tmpPath, destPath); err != nil {
			return "", "", 0, err
		}
		cleanupTmp = false
	}

	return storageKey, shaHex, uint64(written), nil
}

// Open opens a stored file safely, rejecting path traversal outside rootDir.
func (s *LocalStore) Open(_ context.Context, storageKey string) (*os.File, os.FileInfo, error) {
	clean := filepath.Clean(filepath.FromSlash(storageKey))
	if strings.HasPrefix(clean, "..") || filepath.IsAbs(clean) {
		return nil, nil, errors.New("invalid storage key")
	}
	full := filepath.Join(s.rootDir, clean)
	f, err := os.Open(full)
	if err != nil {
		return nil, nil, err
	}
	info, err := f.Stat()
	if err != nil {
		_ = f.Close()
		return nil, nil, err
	}
	return f, info, nil
}
