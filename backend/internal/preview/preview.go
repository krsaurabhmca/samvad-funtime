package preview

import (
	"context"
	"encoding/json"
	"errors"
	"html"
	"io"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"time"

	"funtime/backend/internal/httpx"
)

// LinkPreview contains Open Graph / HTML metadata extracted from a URL.
type LinkPreview struct {
	URL         string `json:"url"`
	Title       string `json:"title"`
	Description string `json:"description"`
	ImageURL    string `json:"image_url,omitempty"`
	SiteName    string `json:"site_name,omitempty"`
	Domain      string `json:"domain"`
}

type cacheEntry struct {
	data      LinkPreview
	expiresAt time.Time
}

// Handler fetches and caches sanitized link previews.
type Handler struct {
	client *http.Client
	mu     sync.RWMutex
	cache  map[string]cacheEntry
}

// NewSafeHTTPClient constructs an http.Client that blocks private, loopback, and link-local IPs.
func NewSafeHTTPClient(timeout time.Duration) *http.Client {
	dialer := &net.Dialer{Timeout: 3 * time.Second}
	transport := &http.Transport{
		DialContext: func(ctx context.Context, network, addr string) (net.Conn, error) {
			host, port, err := net.SplitHostPort(addr)
			if err != nil {
				return nil, err
			}
			ips, err := net.DefaultResolver.LookupIPAddr(ctx, host)
			if err != nil || len(ips) == 0 {
				return nil, errors.New("dns lookup failed")
			}
			for _, ip := range ips {
				if isBlockedIP(ip.IP) {
					return nil, errors.New("blocked private or loopback address")
				}
			}
			return dialer.DialContext(ctx, network, net.JoinHostPort(ips[0].IP.String(), port))
		},
	}

	return &http.Client{
		Timeout:   timeout,
		Transport: transport,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if len(via) >= 4 {
				return errors.New("too many redirects")
			}
			if err := ValidatePublicURL(req.URL.String()); err != nil {
				return err
			}
			return nil
		},
	}
}

// NewHandler constructs a link preview Handler with SSRF protections.
func NewHandler() *Handler {
	return &Handler{
		client: NewSafeHTTPClient(4 * time.Second),
		cache:  make(map[string]cacheEntry),
	}
}

// ValidatePublicURL ensures the target URL is http/https and not a literal private/loopback host.
func ValidatePublicURL(raw string) error {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil {
		return errors.New("invalid url")
	}
	if u.Scheme != "http" && u.Scheme != "https" {
		return errors.New("only http and https URLs are allowed")
	}
	host := strings.ToLower(u.Hostname())
	if host == "" || host == "localhost" || strings.HasSuffix(host, ".local") || strings.HasSuffix(host, ".internal") {
		return errors.New("disallowed host")
	}
	if ip := net.ParseIP(host); ip != nil && isBlockedIP(ip) {
		return errors.New("disallowed IP address")
	}
	return nil
}

func isBlockedIP(ip net.IP) bool {
	return ip.IsLoopback() ||
		ip.IsPrivate() ||
		ip.IsLinkLocalUnicast() ||
		ip.IsLinkLocalMulticast() ||
		ip.IsMulticast() ||
		ip.IsUnspecified()
}

// GetPreview handles GET /v1/link-preview?url=...
func (h *Handler) GetPreview(w http.ResponseWriter, r *http.Request) {
	rawURL := strings.TrimSpace(r.URL.Query().Get("url"))
	if err := ValidatePublicURL(rawURL); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}

	if cached, ok := h.getCached(rawURL); ok {
		httpx.WriteJSON(w, http.StatusOK, map[string]any{"preview": cached})
		return
	}

	if ytID := extractYouTubeID(rawURL); ytID != "" {
		p := h.fetchYouTubePreview(r.Context(), rawURL, ytID)
		h.putCached(rawURL, p)
		httpx.WriteJSON(w, http.StatusOK, map[string]any{"preview": p})
		return
	}

	req, err := http.NewRequestWithContext(r.Context(), http.MethodGet, rawURL, nil)
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid url")
		return
	}
	req.Header.Set("User-Agent", "FuntimeLinkPreview/1.0 (+https://funtime.local)")
	req.Header.Set("Accept", "text/html,application/xhtml+xml")

	resp, err := h.client.Do(req)
	if err != nil {
		httpx.WriteError(w, http.StatusBadGateway, "could not fetch link preview")
		return
	}
	defer resp.Body.Close()

	bodyBytes, err := io.ReadAll(io.LimitReader(resp.Body, 512*1024))
	if err != nil {
		httpx.WriteError(w, http.StatusBadGateway, "failed to read response")
		return
	}

	finalURL := rawURL
	if resp.Request != nil && resp.Request.URL != nil {
		finalURL = resp.Request.URL.String()
	}

	p := ExtractMetadata(finalURL, string(bodyBytes))
	h.putCached(rawURL, p)

	httpx.WriteJSON(w, http.StatusOK, map[string]any{"preview": p})
}

func (h *Handler) getCached(rawURL string) (LinkPreview, bool) {
	h.mu.RLock()
	defer h.mu.RUnlock()
	entry, ok := h.cache[rawURL]
	if !ok || time.Now().After(entry.expiresAt) {
		return LinkPreview{}, false
	}
	return entry.data, true
}

func (h *Handler) putCached(rawURL string, data LinkPreview) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if len(h.cache) >= 500 {
		now := time.Now()
		for k, v := range h.cache {
			if now.After(v.expiresAt) {
				delete(h.cache, k)
			}
		}
		if len(h.cache) >= 500 {
			for k := range h.cache {
				delete(h.cache, k)
				break
			}
		}
	}
	h.cache[rawURL] = cacheEntry{
		data:      data,
		expiresAt: time.Now().Add(15 * time.Minute),
	}
}

var (
	metaTagRe = regexp.MustCompile(`(?is)<meta\s+[^>]*?>`)
	attrRe    = regexp.MustCompile(`(?is)([a-zA-Z0-9_:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')`)
	titleRe   = regexp.MustCompile(`(?is)<title[^>]*>(.*?)</title>`)
)

// ExtractMetadata parses Open Graph and standard HTML meta tags from an HTML document.
func ExtractMetadata(pageURL, rawHTML string) LinkPreview {
	parsed, _ := url.Parse(pageURL)
	domain := ""
	if parsed != nil {
		domain = strings.TrimPrefix(strings.ToLower(parsed.Hostname()), "www.")
	}

	meta := make(map[string]string)
	for _, tag := range metaTagRe.FindAllString(rawHTML, 80) {
		attrs := make(map[string]string)
		for _, m := range attrRe.FindAllStringSubmatch(tag, -1) {
			key := strings.ToLower(m[1])
			val := m[2]
			if val == "" {
				val = m[3]
			}
			attrs[key] = html.UnescapeString(strings.TrimSpace(val))
		}
		key := strings.ToLower(attrs["property"])
		if key == "" {
			key = strings.ToLower(attrs["name"])
		}
		if key != "" && attrs["content"] != "" {
			if _, exists := meta[key]; !exists {
				meta[key] = attrs["content"]
			}
		}
	}

	title := firstNonEmpty(meta["og:title"], meta["twitter:title"])
	if title == "" {
		if m := titleRe.FindStringSubmatch(rawHTML); len(m) > 1 {
			title = html.UnescapeString(strings.TrimSpace(m[1]))
		}
	}
	if title == "" {
		title = domain
	}

	desc := firstNonEmpty(meta["og:description"], meta["twitter:description"], meta["description"])
	siteName := firstNonEmpty(meta["og:site_name"], domain)
	imageURL := firstNonEmpty(meta["og:image"], meta["twitter:image"])
	if imageURL != "" && parsed != nil {
		if imgParsed, err := url.Parse(imageURL); err == nil {
			imageURL = parsed.ResolveReference(imgParsed).String()
		}
	}

	return LinkPreview{
		URL:         pageURL,
		Title:       truncate(title, 140),
		Description: truncate(desc, 220),
		ImageURL:    imageURL,
		SiteName:    truncate(siteName, 60),
		Domain:      domain,
	}
}

var ytIDPattern = regexp.MustCompile(`^[a-zA-Z0-9_-]{11}$`)

func extractYouTubeID(rawURL string) string {
	u, err := url.Parse(strings.TrimSpace(rawURL))
	if err != nil {
		return ""
	}
	host := strings.TrimPrefix(strings.ToLower(u.Hostname()), "www.")
	host = strings.TrimPrefix(host, "m.")
	pathParts := strings.Split(strings.Trim(u.Path, "/"), "/")

	var id string
	switch host {
	case "youtu.be":
		if len(pathParts) > 0 {
			id = pathParts[0]
		}
	case "youtube.com", "youtube-nocookie.com":
		if v := u.Query().Get("v"); v != "" {
			id = v
		} else if len(pathParts) >= 2 && (pathParts[0] == "shorts" || pathParts[0] == "embed" || pathParts[0] == "live") {
			id = pathParts[1]
		}
	}

	if ytIDPattern.MatchString(id) {
		return id
	}
	return ""
}

func (h *Handler) fetchYouTubePreview(ctx context.Context, rawURL, ytID string) LinkPreview {
	fallback := LinkPreview{
		URL:         rawURL,
		Title:       "YouTube Video",
		Description: "Watch on YouTube",
		ImageURL:    "https://i.ytimg.com/vi/" + ytID + "/hqdefault.jpg",
		SiteName:    "YouTube",
		Domain:      "youtube.com",
	}

	oembedURL := "https://www.youtube.com/oembed?url=" + url.QueryEscape("https://www.youtube.com/watch?v="+ytID) + "&format=json"
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, oembedURL, nil)
	if err != nil {
		return fallback
	}
	req.Header.Set("User-Agent", "FuntimeLinkPreview/1.0")

	resp, err := h.client.Do(req)
	if err != nil || resp.StatusCode != http.StatusOK {
		if resp != nil {
			_ = resp.Body.Close()
		}
		return fallback
	}
	defer resp.Body.Close()

	var oe struct {
		Title        string `json:"title"`
		AuthorName   string `json:"author_name"`
		ThumbnailURL string `json:"thumbnail_url"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 64*1024)).Decode(&oe); err != nil {
		return fallback
	}

	if t := strings.TrimSpace(oe.Title); t != "" {
		fallback.Title = truncate(t, 140)
	}
	if a := strings.TrimSpace(oe.AuthorName); a != "" {
		fallback.Description = truncate("By "+a, 220)
	}
	if thumb := strings.TrimSpace(oe.ThumbnailURL); thumb != "" {
		fallback.ImageURL = thumb
	}
	return fallback
}

func firstNonEmpty(vals ...string) string {
	for _, v := range vals {
		if s := strings.TrimSpace(v); s != "" {
			return s
		}
	}
	return ""
}

func truncate(s string, max int) string {
	r := []rune(strings.Join(strings.Fields(s), " "))
	if len(r) <= max {
		return string(r)
	}
	return string(r[:max-1]) + "…"
}
