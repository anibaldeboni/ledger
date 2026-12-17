package updatecheck

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func newTestClient(t *testing.T, handler http.HandlerFunc) (*Client, *httptest.Server) {
	t.Helper()
	srv := httptest.NewServer(handler)
	t.Cleanup(srv.Close)
	return &Client{ReleasesURL: srv.URL, HTTPClient: srv.Client()}, srv
}

func newReleaseServer(t *testing.T, tagName, htmlURL string) (*Client, *int) {
	t.Helper()
	requests := 0
	client, _ := newTestClient(t, func(w http.ResponseWriter, r *http.Request) {
		requests++
		if r.Method != http.MethodGet {
			t.Errorf("method = %s, want GET", r.Method)
		}
		if got := r.Header.Get("Accept"); got != "application/vnd.github+json" {
			t.Errorf("Accept = %q, want application/vnd.github+json", got)
		}
		if r.Header.Get("User-Agent") == "" {
			t.Error("User-Agent must be set for the GitHub API")
		}
		w.Header().Set("Content-Type", "application/json")
		writeJSON(t, w, map[string]string{"tag_name": tagName, "html_url": htmlURL})
	})
	return client, &requests
}

func writeJSON(t *testing.T, w http.ResponseWriter, value any) {
	t.Helper()
	if err := json.NewEncoder(w).Encode(value); err != nil {
		t.Errorf("encode response: %v", err)
	}
}

func TestLatestReportsNewerRelease(t *testing.T) {
	client, _ := newReleaseServer(t, "v1.2.0", "https://github.com/anibaldeboni/ledger/releases/tag/v1.2.0")

	info := client.Latest(context.Background(), "v1.1.9")

	want := Info{
		Available: true,
		Version:   "v1.2.0",
		URL:       "https://github.com/anibaldeboni/ledger/releases/tag/v1.2.0",
	}
	if info != want {
		t.Fatalf("Latest() = %+v, want %+v", info, want)
	}
}

func TestLatestDefaults(t *testing.T) {
	if defaultReleasesURL != "https://api.github.com/repos/anibaldeboni/ledger/releases/latest" {
		t.Fatalf("defaultReleasesURL = %q", defaultReleasesURL)
	}
	if defaultHTTPClient.Timeout != 5*time.Second {
		t.Fatalf("default timeout = %v, want 5s", defaultHTTPClient.Timeout)
	}
	if maxResponseBytes != 1<<20 {
		t.Fatalf("maxResponseBytes = %d, want 1 MiB", maxResponseBytes)
	}
}

func TestLatestUsesNumericVersionOrder(t *testing.T) {
	for _, tc := range []struct{ current, latest string }{
		{"v1.9.9", "v1.10.0"},
		{"v1.2.0", " v1.3.0 "},
	} {
		client, _ := newReleaseServer(t, tc.latest, "https://github.com/anibaldeboni/ledger/releases/tag/"+strings.TrimSpace(tc.latest))
		info := client.Latest(context.Background(), tc.current)
		if !info.Available || info.Version != strings.TrimSpace(tc.latest) {
			t.Fatalf("Latest(%q) for latest %q = %+v, want available", tc.current, tc.latest, info)
		}
	}
}

func TestLatestResponseSizeBoundary(t *testing.T) {
	payload := `{"tag_name":"v1.2.0","html_url":"https://github.com/anibaldeboni/ledger/releases/tag/v1.2.0"}`
	for _, tc := range []struct {
		name      string
		body      string
		available bool
	}{
		{"exactly max", payload + strings.Repeat(" ", maxResponseBytes-len(payload)), true},
		{"over max", payload + strings.Repeat(" ", maxResponseBytes+1-len(payload)), false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			client, _ := newTestClient(t, func(w http.ResponseWriter, r *http.Request) {
				_, _ = w.Write([]byte(tc.body))
			})
			if got := client.Latest(context.Background(), "v1.0.0"); got.Available != tc.available {
				t.Fatalf("Latest() = %+v, available want %v", got, tc.available)
			}
		})
	}
}

func TestLatestTimeout(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		<-r.Context().Done()
	}))
	t.Cleanup(srv.Close)
	client := &Client{ReleasesURL: srv.URL, HTTPClient: &http.Client{Timeout: 100 * time.Millisecond}}

	start := time.Now()
	if got := client.Latest(context.Background(), "v1.0.0"); got != (Info{}) {
		t.Fatalf("Latest() = %+v, want zero Info", got)
	}
	if elapsed := time.Since(start); elapsed > 2*time.Second {
		t.Fatalf("Latest() took %v, want a bounded timeout", elapsed)
	}
}

func TestLatestIgnoresEqualOlderAndInvalidVersions(t *testing.T) {
	cases := []struct {
		name    string
		current string
		latest  string
	}{
		{name: "equal", current: "v1.2.0", latest: "v1.2.0"},
		{name: "current newer", current: "v1.3.0", latest: "v1.2.0"},
		{name: "current newer prerelease order", current: "v1.2.0", latest: "v1.2.0-beta"},
		{name: "current invalid", current: "banana", latest: "v1.2.0"},
		{name: "latest invalid", current: "v1.0.0", latest: "nightly"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			client, _ := newReleaseServer(t, tc.latest, "https://github.com/anibaldeboni/ledger/releases/tag/"+tc.latest)
			if info := client.Latest(context.Background(), tc.current); info != (Info{}) {
				t.Fatalf("Latest() = %+v, want zero Info", info)
			}
		})
	}
}

func TestLatestDevVersionSkipsRequest(t *testing.T) {
	client, requests := newReleaseServer(t, "v1.2.0", "https://github.com/anibaldeboni/ledger/releases/tag/v1.2.0")

	if info := client.Latest(context.Background(), "dev"); info != (Info{}) {
		t.Fatalf("Latest(dev) = %+v, want zero Info", info)
	}
	if info := client.Latest(context.Background(), ""); info != (Info{}) {
		t.Fatalf("Latest(empty) = %+v, want zero Info", info)
	}
	if *requests != 0 {
		t.Fatalf("requests = %d, want 0", *requests)
	}
}

func TestLatestSwallowsFailures(t *testing.T) {
	cases := []struct {
		name    string
		handler http.HandlerFunc
		ctx     func() (context.Context, context.CancelFunc)
	}{
		{
			name: "http forbidden",
			handler: func(w http.ResponseWriter, r *http.Request) {
				w.WriteHeader(http.StatusForbidden)
			},
		},
		{
			name: "http not found",
			handler: func(w http.ResponseWriter, r *http.Request) {
				w.WriteHeader(http.StatusNotFound)
			},
		},
		{
			name: "http server error",
			handler: func(w http.ResponseWriter, r *http.Request) {
				w.WriteHeader(http.StatusInternalServerError)
			},
		},
		{
			name: "http accepted is not a release",
			handler: func(w http.ResponseWriter, r *http.Request) {
				w.WriteHeader(http.StatusAccepted)
			},
		},
		{
			name: "invalid json",
			handler: func(w http.ResponseWriter, r *http.Request) {
				_, _ = w.Write([]byte("{"))
			},
		},
		{
			name: "missing release url",
			handler: func(w http.ResponseWriter, r *http.Request) {
				writeJSON(t, w, map[string]string{"tag_name": "v1.2.0"})
			},
		},
		{
			name: "whitespace release url",
			handler: func(w http.ResponseWriter, r *http.Request) {
				writeJSON(t, w, map[string]string{"tag_name": "v1.2.0", "html_url": "   "})
			},
		},
		{
			name: "oversized response",
			handler: func(w http.ResponseWriter, r *http.Request) {
				_, _ = w.Write(make([]byte, maxResponseBytes+1))
			},
		},
		{
			name:    "cancelled context",
			handler: func(w http.ResponseWriter, r *http.Request) {},
			ctx: func() (context.Context, context.CancelFunc) {
				ctx, cancel := context.WithCancel(context.Background())
				cancel()
				return ctx, cancel
			},
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			client, _ := newTestClient(t, tc.handler)
			ctx := context.Background()
			if tc.ctx != nil {
				var cancel context.CancelFunc
				ctx, cancel = tc.ctx()
				defer cancel()
			}
			if info := client.Latest(ctx, "v1.0.0"); info != (Info{}) {
				t.Fatalf("Latest() = %+v, want zero Info", info)
			}
		})
	}
}

func TestLatestSwallowsNetworkFailure(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {}))
	client := &Client{ReleasesURL: srv.URL, HTTPClient: srv.Client()}
	srv.Close()

	if info := client.Latest(context.Background(), "v1.0.0"); info != (Info{}) {
		t.Fatalf("Latest() = %+v, want zero Info", info)
	}
}
