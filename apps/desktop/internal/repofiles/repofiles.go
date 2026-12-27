// Package repofiles reads files live from the app's own repo on GitHub (the
// extension catalog, the doodles): what is merged there reaches everyone with
// no app release.
//
// A folder is listed by its tree, with its ETag, so one that hasn't changed
// costs no quota. The user's `gh` login is used when there is one; without it
// the public API's 60 calls an hour are enough, and files come from
// raw.githubusercontent.com, checked against their blob sha.
package repofiles

import (
	"context"
	"crypto/sha1"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"strings"
	"sync"
	"time"
)

const (
	Repo   = "Darshan-Naik/Qterm"
	Branch = "main"

	// Timeout is how long one request may take.
	Timeout       = 20 * time.Second
	maxTreeBytes  = 8 * 1024 * 1024
	ghTokenFresh  = 10 * time.Minute
	ghTokenWithin = 5 * time.Second
	userAgent     = "Qterm/1"
	symlinkMode   = "120000"
)

// Entry is one file or folder of a listed folder, by its path inside it.
type Entry struct {
	Path string `json:"path"`
	Mode string `json:"mode"`
	Type string `json:"type"` // blob | tree | commit
	Sha  string `json:"sha"`
	Size int64  `json:"size"`
}

// IsFile is false for folders, submodules and links: nothing read from the
// repo may point outside itself.
func (e Entry) IsFile() bool { return e.Type == "blob" && e.Mode != symlinkMode }

type etagged struct {
	etag string
	body []byte
}

// Client reads the repo's default branch.
type Client struct {
	API   string // https://api.github.com/repos/<repo>
	Raw   string // https://raw.githubusercontent.com/<repo>/<branch>; "" for the API alone
	Token func() string

	http  *http.Client
	mu    sync.Mutex
	etags map[string]etagged
}

// New reads the app's repo as the user's GitHub CLI login, when there is one.
func New() *Client {
	return &Client{
		API:   "https://api.github.com/repos/" + Repo,
		Raw:   "https://raw.githubusercontent.com/" + Repo + "/" + Branch,
		Token: ghToken,
		http:  &http.Client{Timeout: Timeout},
		etags: map[string]etagged{},
	}
}

var ghLogin struct {
	mu    sync.Mutex
	at    time.Time
	token string
}

// ghToken is the GitHub CLI's token, asked for at most every ten minutes; ""
// when gh is missing or signed out.
func ghToken() string {
	ghLogin.mu.Lock()
	defer ghLogin.mu.Unlock()
	if !ghLogin.at.IsZero() && time.Since(ghLogin.at) < ghTokenFresh {
		return ghLogin.token
	}
	ghLogin.at = time.Now()
	ghLogin.token = ""
	bin, err := exec.LookPath("gh")
	if err != nil {
		return ""
	}
	ctx, cancel := context.WithTimeout(context.Background(), ghTokenWithin)
	defer cancel()
	cmd := exec.CommandContext(ctx, bin, "auth", "token")
	cmd.Env = append(os.Environ(), "GH_PROMPT_DISABLED=1", "GH_NO_UPDATE_NOTIFIER=1")
	if out, err := cmd.Output(); err == nil {
		ghLogin.token = strings.TrimSpace(string(out))
	}
	return ghLogin.token
}

func (c *Client) token() string {
	if c.Token == nil {
		return ""
	}
	return c.Token()
}

func (c *Client) request(ctx context.Context, rawURL, accept string, api bool) (*http.Request, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, rawURL, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", userAgent)
	if accept != "" {
		req.Header.Set("Accept", accept)
	}
	if api {
		req.Header.Set("X-GitHub-Api-Version", "2022-11-28")
		if t := c.token(); t != "" {
			req.Header.Set("Authorization", "Bearer "+t)
		}
	}
	return req, nil
}

func githubError(resp *http.Response, doing string) error {
	if resp.StatusCode == http.StatusForbidden || resp.StatusCode == http.StatusTooManyRequests {
		if resp.Header.Get("X-RateLimit-Remaining") == "0" {
			return errors.New("GitHub's hourly limit is used up. Sign in with gh auth login, or try again later.")
		}
	}
	if resp.StatusCode == http.StatusNotFound {
		return fmt.Errorf("Couldn't %s: not found on GitHub.", doing)
	}
	return fmt.Errorf("Couldn't %s (%s).", doing, resp.Status)
}

// List is what dir holds on the default branch now, everything below it too
// when recursive. doing finishes "Couldn't ..." in what a failure says.
func (c *Client) List(ctx context.Context, dir string, recursive bool, doing string) ([]Entry, error) {
	rawURL := c.API + "/git/trees/" + url.PathEscape(Branch+":"+dir)
	if recursive {
		rawURL += "?recursive=1"
	}
	body, err := c.getCached(ctx, rawURL, doing)
	if err != nil {
		return nil, err
	}
	var tree struct {
		Tree []Entry `json:"tree"`
	}
	if err := json.Unmarshal(body, &tree); err != nil {
		return nil, err
	}
	return tree.Tree, nil
}

// getCached reads an API URL, sending the last ETag so an unchanged answer
// costs nothing.
func (c *Client) getCached(ctx context.Context, rawURL, doing string) ([]byte, error) {
	req, err := c.request(ctx, rawURL, "application/vnd.github+json", true)
	if err != nil {
		return nil, err
	}
	c.mu.Lock()
	prev, had := c.etags[rawURL]
	c.mu.Unlock()
	if had {
		req.Header.Set("If-None-Match", prev.etag)
	}
	resp, err := c.http.Do(req)
	if err != nil {
		return nil, fmt.Errorf("Couldn't reach GitHub to %s.", doing)
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusNotModified && had {
		return prev.body, nil
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, githubError(resp, doing)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxTreeBytes))
	if err != nil {
		return nil, err
	}
	if tag := resp.Header.Get("ETag"); tag != "" {
		c.mu.Lock()
		c.etags[rawURL] = etagged{etag: tag, body: body}
		c.mu.Unlock()
	}
	return body, nil
}

// BlobSha is git's object id for content. A sha's content never changes, so
// what was read by one is safe to keep.
func BlobSha(data []byte) string {
	h := sha1.New()
	fmt.Fprintf(h, "blob %d\x00", len(data))
	h.Write(data)
	return hex.EncodeToString(h.Sum(nil))
}

// Read fetches the file at path in the repo, as listed with sha, up to one
// byte past limit: raw first when signed out (no API quota), else the API.
func (c *Client) Read(ctx context.Context, path, sha string, limit int64, doing string) ([]byte, error) {
	if c.Raw != "" && c.token() == "" {
		if data, err := c.readRaw(ctx, path, sha, limit); err == nil {
			return data, nil
		}
	}
	req, err := c.request(ctx, c.API+"/git/blobs/"+sha, "application/vnd.github.raw+json", true)
	if err != nil {
		return nil, err
	}
	resp, err := c.http.Do(req)
	if err != nil {
		return nil, fmt.Errorf("Couldn't reach GitHub to %s.", doing)
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, githubError(resp, doing)
	}
	return io.ReadAll(io.LimitReader(resp.Body, limit+1))
}

func (c *Client) readRaw(ctx context.Context, path, sha string, limit int64) ([]byte, error) {
	parts := strings.Split(path, "/")
	for i, p := range parts {
		parts[i] = url.PathEscape(p)
	}
	req, err := c.request(ctx, c.Raw+"/"+strings.Join(parts, "/"), "", false)
	if err != nil {
		return nil, err
	}
	resp, err := c.http.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("raw %s", resp.Status)
	}
	data, err := io.ReadAll(io.LimitReader(resp.Body, limit+1))
	if err != nil {
		return nil, err
	}
	// The branch may have moved since the folder was listed.
	if BlobSha(data) != sha {
		return nil, errors.New("raw content changed")
	}
	return data, nil
}
