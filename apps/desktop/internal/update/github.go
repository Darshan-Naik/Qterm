package update

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"runtime"
	"strings"
	"time"
)

const (
	GitHubOwner = "Darshan-Naik"
	GitHubRepo  = "Qterm"

	AssetARM64        = "Qterm-macos-arm64.dmg"
	AssetLinuxAMD64   = "Qterm-linux-amd64.tar.gz"
	AssetLinuxARM64   = "Qterm-linux-arm64.tar.gz"
	AssetWindowsAMD64 = "Qterm-windows-amd64.zip"
	AssetWindowsARM64 = "Qterm-windows-arm64.zip"

	defaultAPI = "https://api.github.com/repos/" + GitHubOwner + "/" + GitHubRepo + "/releases/latest"
	defaultWeb = "https://github.com/" + GitHubOwner + "/" + GitHubRepo + "/releases/latest"
	preAPI     = "https://api.github.com/repos/" + GitHubOwner + "/" + GitHubRepo + "/releases"
	defaultUA  = "Qterm (+https://github.com/" + GitHubOwner + "/" + GitHubRepo + ")"
	tagAsset   = "https://github.com/" + GitHubOwner + "/" + GitHubRepo + "/releases/download/%s/%s"
	tagDMG     = "https://github.com/" + GitHubOwner + "/" + GitHubRepo + "/releases/download/%s/" + AssetARM64

	ChannelStable = "stable"
	ChannelPre    = "pre"

	githubAccept = "application/vnd.github+json"
	webAccept    = "application/json"
	githubAPIVer = "2022-11-28"

	httpTimeout   = 8 * time.Second
	maxBody       = 1 << 20
	fetchAttempts = 3
	fetchRetry    = 80 * time.Millisecond
	cacheMaxAge   = 24 * time.Hour
)

// Status is what a look at the releases found.
type Status struct {
	Available      bool   `json:"available"`
	CurrentVersion string `json:"currentVersion"`
	LatestVersion  string `json:"latestVersion"`
	DownloadURL    string `json:"downloadUrl"`
	ReleaseURL     string `json:"releaseUrl"`
	ReleaseNotes   string `json:"releaseNotes,omitempty"`
}

// Release is the GitHub latest-release payload we care about.
type Release struct {
	TagName    string  `json:"tag_name"`
	HTMLURL    string  `json:"html_url"`
	Body       string  `json:"body"`
	Draft      bool    `json:"draft"`
	Prerelease bool    `json:"prerelease"`
	Assets     []Asset `json:"assets"`
}

// Asset is a GitHub release file.
type Asset struct {
	Name               string `json:"name"`
	BrowserDownloadURL string `json:"browser_download_url"`
}

// Client fetches GitHub Releases. HTTP and API are overridable in tests.
type Client struct {
	HTTP    *http.Client
	API     string
	Web     string
	UA      string
	Cache   string
	Channel string // stable (default) | pre
}

func Default() *Client {
	return &Client{
		HTTP:    &http.Client{Timeout: 2 * httpTimeout},
		API:     defaultAPI,
		Web:     defaultWeb,
		UA:      defaultUA,
		Cache:   defaultCacheFile(),
		Channel: ChannelStable,
	}
}

// NormalizeChannel returns stable or pre.
func NormalizeChannel(ch string) string {
	if strings.EqualFold(strings.TrimSpace(ch), ChannelPre) {
		return ChannelPre
	}
	return ChannelStable
}

// Check compares current to the latest GitHub Release (Apple Silicon DMG).
func (c *Client) Check(ctx context.Context, current string) (Status, error) {
	current = Normalize(current)
	st := Status{CurrentVersion: current}
	rel, err := c.Latest(ctx)
	if err != nil {
		if errors.Is(err, errNotFound) {
			return st, nil
		}
		return st, err
	}
	c.saveCachedRelease(rel)
	return Evaluate(current, rel, c.allowPrerelease()), nil
}

func (c *Client) allowPrerelease() bool {
	return NormalizeChannel(c.Channel) == ChannelPre
}

func (c *Client) Latest(ctx context.Context) (Release, error) {
	if c.allowPrerelease() {
		return c.latestIncludingPre(ctx)
	}
	// Prefer github.com (no REST quota). api.github.com is 60/hour per IP and
	// returns 403 when Cursor or the site has already used that budget.
	var first error
	if c.webURL() != "" {
		rel, err := c.latestFromWeb(ctx)
		if err == nil {
			return rel, nil
		}
		first = err
		if !shouldFallback(err) {
			return Release{}, err
		}
	}
	rel, err := c.latestWithRetry(ctx, func() (Release, error) {
		return c.latestJSON(ctx, c.apiURL(), githubAccept, true)
	})
	if err == nil {
		return rel, nil
	}
	if first != nil {
		return Release{}, first
	}
	return Release{}, err
}

func (c *Client) latestIncludingPre(ctx context.Context) (Release, error) {
	api := preAPI
	if c.API != "" && c.API != defaultAPI {
		api = strings.TrimSuffix(c.API, "/latest")
	}
	body, status, err := c.get(ctx, api, githubAccept, true)
	if err != nil {
		return Release{}, err
	}
	if status == http.StatusNotFound {
		return Release{}, errNotFound
	}
	if status < 200 || status >= 300 {
		return Release{}, &httpError{status: status}
	}
	var list []Release
	if err := json.Unmarshal(body, &list); err != nil {
		return Release{}, err
	}
	for _, rel := range list {
		if rel.Draft {
			continue
		}
		if Normalize(rel.TagName) == "" {
			continue
		}
		return rel, nil
	}
	return Release{}, errNotFound
}

func (c *Client) latestFromWeb(ctx context.Context) (Release, error) {
	rel, err := c.latestWithRetry(ctx, func() (Release, error) {
		return c.latestJSON(ctx, c.webURL(), webAccept, false)
	})
	if err != nil {
		return Release{}, err
	}
	return webRelease(rel.TagName), nil
}

func (c *Client) latestWithRetry(ctx context.Context, fn func() (Release, error)) (Release, error) {
	var last error
	for i := 0; i < fetchAttempts; i++ {
		if i > 0 {
			timer := time.NewTimer(time.Duration(i) * fetchRetry)
			select {
			case <-ctx.Done():
				timer.Stop()
				return Release{}, ctx.Err()
			case <-timer.C:
			}
		}
		rel, err := fn()
		if err == nil {
			return rel, nil
		}
		last = err
		if !retryable(err) {
			return Release{}, err
		}
	}
	return Release{}, last
}

func platformAsset(goos, goarch string) string {
	switch goos {
	case "darwin":
		if goarch == "arm64" {
			return AssetARM64
		}
	case "linux":
		switch goarch {
		case "amd64":
			return AssetLinuxAMD64
		case "arm64":
			return AssetLinuxARM64
		}
	case "windows":
		switch goarch {
		case "amd64":
			return AssetWindowsAMD64
		case "arm64":
			return AssetWindowsARM64
		}
	}
	return ""
}

func currentAsset() string {
	return platformAsset(runtime.GOOS, runtime.GOARCH)
}

func webRelease(tag string) Release {
	tag = strings.TrimSpace(tag)
	if tag == "" {
		return Release{}
	}
	html := "https://github.com/" + GitHubOwner + "/" + GitHubRepo + "/releases/tag/" + tag
	var assets []Asset
	if name := currentAsset(); name != "" {
		assets = []Asset{{
			Name:               name,
			BrowserDownloadURL: fmt.Sprintf(tagAsset, tag, name),
		}}
	}
	return Release{
		TagName: tag,
		HTMLURL: html,
		Assets:  assets,
	}
}

func (c *Client) latestJSON(ctx context.Context, url, accept string, restAPI bool) (Release, error) {
	body, status, err := c.get(ctx, url, accept, restAPI)
	if err != nil {
		return Release{}, err
	}
	if status == http.StatusNotFound {
		return Release{}, errNotFound
	}
	if status < 200 || status >= 300 {
		return Release{}, httpError{status: status, body: body}
	}
	var rel Release
	if err := json.Unmarshal(body, &rel); err != nil {
		return Release{}, err
	}
	if strings.TrimSpace(rel.TagName) == "" {
		return Release{}, errNotFound
	}
	return rel, nil
}

func (c *Client) get(ctx context.Context, url, accept string, restAPI bool) ([]byte, int, error) {
	httpClient := c.HTTP
	if httpClient == nil {
		httpClient = &http.Client{Timeout: 2 * httpTimeout}
	}
	reqCtx, cancel := context.WithTimeout(ctx, httpTimeout)
	defer cancel()
	req, err := http.NewRequestWithContext(reqCtx, http.MethodGet, url, nil)
	if err != nil {
		return nil, 0, err
	}
	req.Header.Set("Accept", accept)
	req.Header.Set("User-Agent", c.userAgent())
	if restAPI {
		req.Header.Set("X-GitHub-Api-Version", githubAPIVer)
	}
	res, err := httpClient.Do(req)
	if err != nil {
		return nil, 0, err
	}
	defer res.Body.Close()
	body, err := io.ReadAll(io.LimitReader(res.Body, maxBody))
	if err != nil {
		return nil, 0, err
	}
	return body, res.StatusCode, nil
}

func (c *Client) apiURL() string {
	if c != nil && c.API != "" {
		return c.API
	}
	return defaultAPI
}

func (c *Client) webURL() string {
	if c == nil {
		return ""
	}
	return c.Web
}

func (c *Client) userAgent() string {
	if c != nil && c.UA != "" {
		return c.UA
	}
	return defaultUA
}

func shouldFallback(err error) bool {
	if err == nil || errors.Is(err, errNotFound) || errors.Is(err, context.Canceled) {
		return false
	}
	var he httpError
	if errors.As(err, &he) {
		return he.status == http.StatusUnauthorized ||
			he.status == http.StatusForbidden ||
			he.status == http.StatusTooManyRequests ||
			he.status >= 500
	}
	return true
}

func retryable(err error) bool {
	if err == nil || errors.Is(err, errNotFound) || errors.Is(err, context.Canceled) {
		return false
	}
	var he httpError
	if errors.As(err, &he) {
		return he.status == http.StatusTooManyRequests || he.status >= 500
	}
	return true
}

type httpError struct {
	status int
	body   []byte
}

func (e httpError) Error() string {
	if e.status == http.StatusForbidden || e.status == http.StatusTooManyRequests {
		return fmt.Sprintf("github releases: HTTP %d (rate limited). Try again in a few minutes.", e.status)
	}
	return fmt.Sprintf("github releases: HTTP %d", e.status)
}

var errNotFound = errors.New("github releases: not found")

// PickAsset returns the installer download URL for this platform, or "".
func PickAsset(assets []Asset) string {
	return PickAssetFor(assets, runtime.GOOS, runtime.GOARCH)
}

// PickAssetFor returns the installer download URL for goos/goarch, or "".
func PickAssetFor(assets []Asset, goos, goarch string) string {
	want := platformAsset(goos, goarch)
	if want == "" {
		return ""
	}
	for _, a := range assets {
		if a.Name == want {
			return a.BrowserDownloadURL
		}
	}
	var suffix string
	switch goos {
	case "darwin":
		suffix = "-" + goarch + ".dmg"
	case "linux":
		suffix = "-linux-" + goarch + ".tar.gz"
	case "windows":
		suffix = "-windows-" + goarch + ".zip"
	}
	if suffix != "" {
		for _, a := range assets {
			if strings.HasSuffix(strings.ToLower(a.Name), suffix) {
				return a.BrowserDownloadURL
			}
		}
	}
	return ""
}

// Evaluate maps a GitHub release onto an in-app update status.
// When allowPre is false, prereleases are ignored (stable channel).
func Evaluate(current string, rel Release, allowPre bool) Status {
	current = Normalize(current)
	st := Status{CurrentVersion: current}
	if rel.Draft || (rel.Prerelease && !allowPre) {
		return st
	}
	latest := Normalize(rel.TagName)
	if latest == "" {
		return st
	}
	st.LatestVersion = latest
	st.ReleaseURL = rel.HTMLURL
	st.ReleaseNotes = strings.TrimSpace(rel.Body)
	if url := PickAsset(rel.Assets); url != "" {
		st.DownloadURL = url
	} else {
		st.DownloadURL = rel.HTMLURL
	}
	if Compare(current, latest) >= 0 {
		return st
	}
	st.Available = true
	return st
}

// TagName returns a v-prefixed release tag for version strings like 1.8.3.
func TagName(version string) string {
	n := Normalize(version)
	if n == "" {
		return ""
	}
	return "v" + n
}

// Notes fetches release notes for a tag/version from the GitHub REST API.
// Empty notes are not an error (older releases may have no body).
func (c *Client) Notes(ctx context.Context, version string) (string, error) {
	tag := TagName(version)
	if tag == "" {
		return "", nil
	}
	if cached, ok := c.loadCachedRelease(); ok && Normalize(cached.TagName) == Normalize(tag) {
		if notes := strings.TrimSpace(cached.Body); notes != "" {
			return notes, nil
		}
	}
	url := c.notesURL(tag)
	body, status, err := c.get(ctx, url, githubAccept, true)
	if err != nil {
		return "", err
	}
	if status == http.StatusNotFound {
		return "", errNotFound
	}
	if status < 200 || status >= 300 {
		return "", httpError{status: status, body: body}
	}
	var rel Release
	if err := json.Unmarshal(body, &rel); err != nil {
		return "", err
	}
	notes := strings.TrimSpace(rel.Body)
	if notes != "" {
		if cached, ok := c.loadCachedRelease(); ok && Normalize(cached.TagName) == Normalize(rel.TagName) {
			cached.Body = notes
			c.saveCachedRelease(cached)
		}
	}
	return notes, nil
}

func (c *Client) notesURL(tag string) string {
	base := c.apiURL()
	if strings.HasSuffix(base, "/releases/latest") {
		return strings.TrimSuffix(base, "/latest") + "/tags/" + tag
	}
	if strings.Contains(base, "/releases/tags/") {
		return base
	}
	return strings.TrimRight(base, "/") + "/tags/" + tag
}
