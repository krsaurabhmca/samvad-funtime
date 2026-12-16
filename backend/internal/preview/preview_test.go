package preview

import "testing"

func TestValidatePublicURLBlocksSSRFTargets(t *testing.T) {
	blocked := []string{
		"http://127.0.0.1:8080/health",
		"http://localhost:3306",
		"http://192.168.1.10/admin",
		"http://10.0.0.1/",
		"http://169.254.169.254/latest/meta-data",
		"file:///etc/passwd",
		"javascript:alert(1)",
	}
	for _, u := range blocked {
		if err := ValidatePublicURL(u); err == nil {
			t.Fatalf("expected URL %q to be blocked", u)
		}
	}

	allowed := []string{
		"https://golang.org/doc/",
		"http://example.com/article",
	}
	for _, u := range allowed {
		if err := ValidatePublicURL(u); err != nil {
			t.Fatalf("expected URL %q to be allowed, got error: %v", u, err)
		}
	}
}

func TestExtractMetadata(t *testing.T) {
	sample := `<!doctype html><html><head>
		<title>Fallback Title</title>
		<meta property="og:title" content="Go Programming Language" />
		<meta property="og:description" content="Build simple, secure, scalable systems with Go." />
		<meta property="og:image" content="/images/gopher.png" />
		<meta property="og:site_name" content="go.dev" />
	</head><body></body></html>`

	p := ExtractMetadata("https://go.dev/doc/install", sample)
	if p.Title != "Go Programming Language" {
		t.Fatalf("unexpected title: %q", p.Title)
	}
	if p.ImageURL != "https://go.dev/images/gopher.png" {
		t.Fatalf("expected resolved relative image URL, got %q", p.ImageURL)
	}
	if p.SiteName != "go.dev" || p.Domain != "go.dev" {
		t.Fatalf("unexpected site/domain: %+v", p)
	}
}

func TestExtractYouTubeID(t *testing.T) {
	cases := map[string]string{
		"https://www.youtube.com/watch?v=dQw4w9WgXcQ":         "dQw4w9WgXcQ",
		"https://youtu.be/dQw4w9WgXcQ?t=12":                   "dQw4w9WgXcQ",
		"https://youtube.com/shorts/dQw4w9WgXcQ":              "dQw4w9WgXcQ",
		"https://m.youtube.com/watch?v=dQw4w9WgXcQ&list=PL1":  "dQw4w9WgXcQ",
		"https://www.youtube.com/embed/dQw4w9WgXcQ":           "dQw4w9WgXcQ",
		"https://example.com/watch?v=dQw4w9WgXcQ":             "",
	}
	for input, want := range cases {
		if got := extractYouTubeID(input); got != want {
			t.Fatalf("extractYouTubeID(%q) = %q, want %q", input, got, want)
		}
	}
}
