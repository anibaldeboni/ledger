// Package updatecheck compares the running app version with the latest stable GitHub release.
package updatecheck

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"time"

	goversion "github.com/hashicorp/go-version"
)

const (
	defaultReleasesURL = "https://api.github.com/repos/anibaldeboni/ledger/releases/latest"
	maxResponseBytes   = 1 << 20
)

var defaultHTTPClient = &http.Client{Timeout: 5 * time.Second}

// Info describes a newer release available to the user.
type Info struct {
	Available bool   `json:"available"`
	Version   string `json:"version"`
	URL       string `json:"url"`
}

// Client fetches the latest stable release from GitHub.
type Client struct {
	ReleasesURL string
	HTTPClient  *http.Client
}

type release struct {
	TagName string `json:"tag_name"`
	HTMLURL string `json:"html_url"`
}

// Latest returns Info for the latest stable release when it is newer than
// current. Unsupported versions and every request or parsing failure are
// reported as no update available.
func (c *Client) Latest(ctx context.Context, current string) Info {
	if current == "" || current == "dev" {
		return Info{}
	}
	currentVersion, err := goversion.NewVersion(current)
	if err != nil {
		return Info{}
	}

	endpoint := c.ReleasesURL
	if endpoint == "" {
		endpoint = defaultReleasesURL
	}
	httpClient := c.HTTPClient
	if httpClient == nil {
		httpClient = defaultHTTPClient
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return Info{}
	}
	req.Header.Set("Accept", "application/vnd.github+json")
	req.Header.Set("User-Agent", "ledger")

	resp, err := httpClient.Do(req)
	if err != nil {
		return Info{}
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return Info{}
	}

	body, err := io.ReadAll(io.LimitReader(resp.Body, maxResponseBytes+1))
	if err != nil || len(body) > maxResponseBytes {
		return Info{}
	}

	var latest release
	if err := json.Unmarshal(body, &latest); err != nil {
		return Info{}
	}
	tagName := strings.TrimSpace(latest.TagName)
	htmlURL := strings.TrimSpace(latest.HTMLURL)
	latestVersion, err := goversion.NewVersion(tagName)
	if err != nil || htmlURL == "" || !latestVersion.GreaterThan(currentVersion) {
		return Info{}
	}

	return Info{Available: true, Version: tagName, URL: htmlURL}
}
