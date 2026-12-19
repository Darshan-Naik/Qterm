package appext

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
	"path"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"
)

// The extension catalog: apps/extensions on the repo's default branch, read
// live from GitHub. An extension merged there is in every user's catalog on
// their next look, no app release needed. Nothing in it is installed until
// the user picks it.
//
// One call lists it (the folder's tree, by ETag so an unchanged catalog costs
// no quota); manifests are fetched by blob sha and kept, since a sha's
// content never changes. The user's `gh` login is used when there is one;
// without it the public API's 60 calls an hour are enough, and files come
// from raw.githubusercontent.com checked against their blob sha.

const (
	CatalogRepo   = "Darshan-Naik/Qterm"
	CatalogBranch = "main"
	CatalogPath   = "apps/extensions"

	catalogFresh    = 30 * time.Second
	catalogTimeout  = 20 * time.Second
	catalogMaxFiles = 400
	catalogMaxBytes = 40 * 1024 * 1024
	catalogParallel = 6
	ghTokenFresh    = 10 * time.Minute
	// CatalogImagePrefix is where the asset server serves catalog screenshots.
	CatalogImagePrefix = "/catalog/"
)

var (
	catalogImageTypes = map[string]string{
		".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
		".gif": "image/gif", ".webp": "image/webp", ".avif": "image/avif",
	}
	readmeName = regexp.MustCompile(`(?i)^readme\.md$`)
	shaName    = regexp.MustCompile(`^[0-9a-f]{40}$`)
)

// CatalogEntry is one extension in the catalog.
type CatalogEntry struct {
	Folder string `json:"folder"`
	// Sha is the folder's tree: it changes whenever anything in it does.
	Sha      string   `json:"sha"`
	Manifest Manifest `json:"manifest"`
	// Screenshots are served by the asset server under CatalogImagePrefix,
	// in the manifest's order.
	Screenshots []string `json:"screenshots"`
	HasReadme   bool     `json:"hasReadme"`
}

// CatalogList is the catalog as last read. Error says why it couldn't be
// read just now; Entries are then the last good ones.
type CatalogList struct {
	Entries []CatalogEntry `json:"entries"`
	Error   string         `json:"error,omitempty"`
}

type catalogFile struct {
	Path string
	Sha  string
	Size int64
}

type catalogFolder struct {
	Folder string
	Sha    string
	Files  []catalogFile
}

type etagged struct {
	etag string
	body []byte
}

// Catalog reads and downloads the extension catalog.
type Catalog struct {
	API    string // https://api.github.com/repos/<repo>
	Raw    string // https://raw.githubusercontent.com/<repo>/<branch>/<path>
	Tree   string // tree-ish listed: <branch>:<path>
	client *http.Client
	token  func() string

	mu        sync.Mutex
	lastAt    time.Time
	folders   []catalogFolder
	entries   []CatalogEntry
	hasLast   bool
	inflight  chan struct{}
	inflightR CatalogList
	manifests map[string]Manifest
	images    map[string]string // served name → blob sha
	etags     map[string]etagged
}

// NewCatalog reads Darshan-Naik/Qterm's apps/extensions on main.
func NewCatalog() *Catalog {
	return &Catalog{
		API:       "https://api.github.com/repos/" + CatalogRepo,
		Raw:       "https://raw.githubusercontent.com/" + CatalogRepo + "/" + CatalogBranch + "/" + CatalogPath,
		Tree:      CatalogBranch + ":" + CatalogPath,
		client:    &http.Client{Timeout: catalogTimeout},
		token:     ghTokenCached(),
		manifests: map[string]Manifest{},
		images:    map[string]string{},
		etags:     map[string]etagged{},
	}
}

// ghTokenCached is the GitHub CLI's token, asked for at most every ten
// minutes; "" when gh is missing or signed out.
func ghTokenCached() func() string {
	var mu sync.Mutex
	var at time.Time
	var token string
	return func() string {
		mu.Lock()
		defer mu.Unlock()
		if !at.IsZero() && time.Since(at) < ghTokenFresh {
			return token
		}
		at = time.Now()
		token = ""
		bin, err := exec.LookPath("gh")
		if err != nil {
			return ""
		}
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		cmd := exec.CommandContext(ctx, bin, "auth", "token")
		cmd.Env = append(os.Environ(), "GH_PROMPT_DISABLED=1", "GH_NO_UPDATE_NOTIFIER=1")
		out, err := cmd.Output()
		if err == nil {
			token = strings.TrimSpace(string(out))
		}
		return token
	}
}

func (c *Catalog) request(ctx context.Context, rawURL, accept string, api bool) (*http.Request, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, rawURL, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "Qterm-Extensions/1")
	if accept != "" {
		req.Header.Set("Accept", accept)
	}
	if api {
		req.Header.Set("X-GitHub-Api-Version", "2022-11-28")
		if c.token != nil {
			if t := c.token(); t != "" {
				req.Header.Set("Authorization", "Bearer "+t)
			}
		}
	}
	return req, nil
}

func githubError(resp *http.Response, doing string) error {
	if resp.StatusCode == http.StatusForbidden || resp.StatusCode == http.StatusTooManyRequests {
		if resp.Header.Get("X-RateLimit-Remaining") == "0" {
			return fmt.Errorf("GitHub's hourly limit is used up. Sign in with gh auth login, or try again later.")
		}
	}
	if resp.StatusCode == http.StatusNotFound {
		return fmt.Errorf("Couldn't %s: not found on GitHub.", doing)
	}
	return fmt.Errorf("Couldn't %s (%s).", doing, resp.Status)
}

// getJSON reads an API URL, sending the last ETag so an unchanged answer
// costs nothing.
func (c *Catalog) getJSON(ctx context.Context, rawURL string, into any) error {
	req, err := c.request(ctx, rawURL, "application/vnd.github+json", true)
	if err != nil {
		return err
	}
	c.mu.Lock()
	prev, had := c.etags[rawURL]
	c.mu.Unlock()
	if had && prev.etag != "" {
		req.Header.Set("If-None-Match", prev.etag)
	}
	resp, err := c.client.Do(req)
	if err != nil {
		return fmt.Errorf("Couldn't reach GitHub to read the extension catalog.")
	}
	defer resp.Body.Close()
	var body []byte
	switch {
	case resp.StatusCode == http.StatusNotModified && had:
		body = prev.body
	case resp.StatusCode >= 200 && resp.StatusCode < 300:
		body, err = io.ReadAll(io.LimitReader(resp.Body, 8*1024*1024))
		if err != nil {
			return err
		}
		if tag := resp.Header.Get("ETag"); tag != "" {
			c.mu.Lock()
			c.etags[rawURL] = etagged{etag: tag, body: body}
			c.mu.Unlock()
		}
	default:
		return githubError(resp, "read the extension catalog")
	}
	return json.Unmarshal(body, into)
}

// blobSha is git's object id for content, to check a raw download.
func blobSha(data []byte) string {
	h := sha1.New()
	fmt.Fprintf(h, "blob %d\x00", len(data))
	h.Write(data)
	return hex.EncodeToString(h.Sum(nil))
}

// blob fetches one file of the catalog: raw first when signed out (no API
// quota), checked against its sha, else the API's blob by sha.
func (c *Catalog) blob(ctx context.Context, folder string, file catalogFile) ([]byte, error) {
	signedIn := c.token != nil && c.token() != ""
	if !signedIn && c.Raw != "" {
		if data, err := c.raw(ctx, folder, file); err == nil {
			return data, nil
		}
	}
	req, err := c.request(ctx, c.API+"/git/blobs/"+file.Sha, "application/vnd.github.raw+json", true)
	if err != nil {
		return nil, err
	}
	resp, err := c.client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("Couldn't reach GitHub to download the extension.")
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, githubError(resp, "download the extension")
	}
	return io.ReadAll(io.LimitReader(resp.Body, catalogMaxBytes+1))
}

func (c *Catalog) raw(ctx context.Context, folder string, file catalogFile) ([]byte, error) {
	parts := strings.Split(folder+"/"+file.Path, "/")
	for i, p := range parts {
		parts[i] = url.PathEscape(p)
	}
	req, err := c.request(ctx, c.Raw+"/"+strings.Join(parts, "/"), "", false)
	if err != nil {
		return nil, err
	}
	resp, err := c.client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("raw %s", resp.Status)
	}
	data, err := io.ReadAll(io.LimitReader(resp.Body, catalogMaxBytes+1))
	if err != nil {
		return nil, err
	}
	// The branch may have moved since the tree was read.
	if blobSha(data) != file.Sha {
		return nil, errors.New("raw content changed")
	}
	return data, nil
}

type treeEntry struct {
	Path string `json:"path"`
	Mode string `json:"mode"`
	Type string `json:"type"`
	Sha  string `json:"sha"`
	Size int64  `json:"size"`
}

// readFolders lists every folder in the catalog with its files. Links and
// submodules are left out: nothing installed may point outside itself.
func (c *Catalog) readFolders(ctx context.Context) ([]catalogFolder, error) {
	var tree struct {
		Tree      []treeEntry `json:"tree"`
		Truncated bool        `json:"truncated"`
	}
	if err := c.getJSON(ctx, c.API+"/git/trees/"+url.PathEscape(c.Tree)+"?recursive=1", &tree); err != nil {
		return nil, err
	}
	byName := map[string]*catalogFolder{}
	var order []string
	for _, e := range tree.Tree {
		if e.Type == "tree" && !strings.Contains(e.Path, "/") && !strings.HasPrefix(e.Path, ".") {
			byName[e.Path] = &catalogFolder{Folder: e.Path, Sha: e.Sha}
			order = append(order, e.Path)
		}
	}
	for _, e := range tree.Tree {
		if e.Type != "blob" || e.Mode == "120000" {
			continue
		}
		top, rest, ok := strings.Cut(e.Path, "/")
		if !ok || rest == "" {
			continue
		}
		if f := byName[top]; f != nil {
			f.Files = append(f.Files, catalogFile{Path: rest, Sha: e.Sha, Size: e.Size})
		}
	}
	out := make([]catalogFolder, 0, len(order))
	for _, name := range order {
		out = append(out, *byName[name])
	}
	return out, nil
}

func (c *Catalog) manifestOf(ctx context.Context, folder catalogFolder) (Manifest, error) {
	var file *catalogFile
	for i := range folder.Files {
		if folder.Files[i].Path == ManifestFileName {
			file = &folder.Files[i]
			break
		}
	}
	if file == nil {
		return Manifest{}, fail("No %s.", ManifestFileName)
	}
	c.mu.Lock()
	known, ok := c.manifests[file.Sha]
	c.mu.Unlock()
	if ok {
		return known, nil
	}
	data, err := c.blob(ctx, folder.Folder, *file)
	if err != nil {
		return Manifest{}, err
	}
	var parsed any
	if err := json.Unmarshal(data, &parsed); err != nil {
		return Manifest{}, fail("%s is not valid JSON: %v", ManifestFileName, err)
	}
	m, err := ParseManifest(parsed)
	if err != nil {
		return Manifest{}, err
	}
	c.mu.Lock()
	c.manifests[file.Sha] = m
	c.mu.Unlock()
	return m, nil
}

func imageName(sha, p string) string {
	ext := strings.ToLower(path.Ext(p))
	if _, ok := catalogImageTypes[ext]; !ok {
		return ""
	}
	return sha + ext
}

func (c *Catalog) read() CatalogList {
	ctx, cancel := context.WithTimeout(context.Background(), 2*catalogTimeout)
	defer cancel()
	folders, err := c.readFolders(ctx)
	if err != nil {
		c.mu.Lock()
		defer c.mu.Unlock()
		return CatalogList{Entries: append([]CatalogEntry(nil), c.entries...), Error: err.Error()}
	}
	entries := make([]CatalogEntry, 0, len(folders))
	images := map[string]string{}
	var wg sync.WaitGroup
	var mu sync.Mutex
	sem := make(chan struct{}, catalogParallel)
	for _, folder := range folders {
		wg.Add(1)
		go func(folder catalogFolder) {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()
			m, err := c.manifestOf(ctx, folder)
			if err != nil {
				return
			}
			shaOf := map[string]string{}
			hasReadme := false
			for _, f := range folder.Files {
				shaOf[f.Path] = f.Sha
				if readmeName.MatchString(f.Path) {
					hasReadme = true
				}
			}
			shots := []string{}
			mu.Lock()
			for _, p := range m.Screenshots {
				if sha := shaOf[p]; sha != "" {
					if name := imageName(sha, p); name != "" {
						images[name] = sha
						shots = append(shots, CatalogImagePrefix+name)
					}
				}
			}
			entries = append(entries, CatalogEntry{
				Folder: folder.Folder, Sha: folder.Sha, Manifest: m, Screenshots: shots, HasReadme: hasReadme,
			})
			mu.Unlock()
		}(folder)
	}
	wg.Wait()
	sort.Slice(entries, func(i, j int) bool {
		return strings.ToLower(entries[i].Manifest.Name) < strings.ToLower(entries[j].Manifest.Name)
	})
	c.mu.Lock()
	c.lastAt = time.Now()
	c.folders = folders
	c.entries = entries
	c.hasLast = true
	c.images = images
	c.mu.Unlock()
	return CatalogList{Entries: append([]CatalogEntry(nil), entries...)}
}

// List is the catalog as it is on GitHub now. Within 30s of the last read it
// answers from that; calls made together share one read.
func (c *Catalog) List(fresh bool) CatalogList {
	c.mu.Lock()
	if !fresh && c.hasLast && time.Since(c.lastAt) < catalogFresh {
		out := CatalogList{Entries: append([]CatalogEntry(nil), c.entries...)}
		c.mu.Unlock()
		return out
	}
	if wait := c.inflight; wait != nil {
		c.mu.Unlock()
		<-wait
		c.mu.Lock()
		defer c.mu.Unlock()
		return c.inflightR
	}
	done := make(chan struct{})
	c.inflight = done
	c.mu.Unlock()

	res := c.read()

	c.mu.Lock()
	c.inflightR = res
	c.inflight = nil
	c.mu.Unlock()
	close(done)
	return res
}

func (c *Catalog) folderNamed(name string) *catalogFolder {
	c.mu.Lock()
	defer c.mu.Unlock()
	for i := range c.folders {
		if c.folders[i].Folder == name {
			f := c.folders[i]
			return &f
		}
	}
	return nil
}

// Stage downloads one catalog extension, as it is on GitHub now, into a
// staging folder. It returns the folder's tree sha.
func (c *Catalog) Stage(dataDir, folderName string) (*Staged, string, error) {
	list := c.List(true)
	if list.Error != "" {
		return nil, "", errors.New(list.Error)
	}
	folder := c.folderNamed(folderName)
	if folder == nil {
		return nil, "", fail("That isn't in the catalog.")
	}
	if len(folder.Files) > catalogMaxFiles {
		return nil, "", fmt.Errorf("That extension has too many files.")
	}
	var total int64
	for _, f := range folder.Files {
		total += f.Size
	}
	if total > catalogMaxBytes {
		return nil, "", fmt.Errorf("That extension is too large.")
	}
	staging, err := newStaging(dataDir)
	if err != nil {
		return nil, "", err
	}
	staged := &Staged{staging: staging, Root: staging}
	ctx, cancel := context.WithTimeout(context.Background(), 3*catalogTimeout)
	defer cancel()
	files := make(chan catalogFile)
	errs := make(chan error, catalogParallel)
	var wg sync.WaitGroup
	for i := 0; i < catalogParallel; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for f := range files {
				rel, err := CleanFile(f.Path, "file")
				if err != nil {
					errs <- fmt.Errorf("The extension holds a path outside itself.")
					return
				}
				data, err := c.blob(ctx, folder.Folder, f)
				if err != nil {
					errs <- err
					return
				}
				target := filepath.Join(staging, filepath.FromSlash(rel))
				if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
					errs <- err
					return
				}
				if err := os.WriteFile(target, data, 0o644); err != nil {
					errs <- err
					return
				}
			}
		}()
	}
	var firstErr error
feed:
	for _, f := range folder.Files {
		select {
		case files <- f:
		case firstErr = <-errs:
			break feed
		}
	}
	close(files)
	wg.Wait()
	if firstErr == nil {
		select {
		case firstErr = <-errs:
		default:
		}
	}
	if firstErr != nil {
		_ = staged.Discard()
		return nil, "", firstErr
	}
	return staged, folder.Sha, nil
}

// Image is a catalog screenshot for the asset server, fetched each time it
// is shown. Only what the catalog lists is fetched.
func (c *Catalog) Image(name string) ([]byte, string, bool) {
	ext := strings.ToLower(path.Ext(name))
	ctype, ok := catalogImageTypes[ext]
	sha := strings.TrimSuffix(name, path.Ext(name))
	if !ok || !shaName.MatchString(sha) {
		return nil, "", false
	}
	c.mu.Lock()
	_, listed := c.images[name]
	c.mu.Unlock()
	if !listed {
		// Right after launch the page may ask before the catalog is read.
		c.List(false)
		c.mu.Lock()
		_, listed = c.images[name]
		c.mu.Unlock()
	}
	if !listed {
		return nil, "", false
	}
	folder, file := c.fileBySha(sha)
	if file == nil {
		return nil, "", false
	}
	ctx, cancel := context.WithTimeout(context.Background(), catalogTimeout)
	defer cancel()
	data, err := c.blob(ctx, folder, *file)
	if err != nil {
		return nil, "", false
	}
	return data, ctype, true
}

func (c *Catalog) fileBySha(sha string) (string, *catalogFile) {
	c.mu.Lock()
	defer c.mu.Unlock()
	for _, folder := range c.folders {
		for i := range folder.Files {
			if folder.Files[i].Sha == sha {
				f := folder.Files[i]
				return folder.Folder, &f
			}
		}
	}
	return "", nil
}

// Readme is a catalog extension's README.md as it is on GitHub now.
func (c *Catalog) Readme(folderName string) (string, bool) {
	c.List(false)
	folder := c.folderNamed(folderName)
	if folder == nil {
		return "", false
	}
	for _, f := range folder.Files {
		if readmeName.MatchString(f.Path) {
			ctx, cancel := context.WithTimeout(context.Background(), catalogTimeout)
			defer cancel()
			data, err := c.blob(ctx, folder.Folder, f)
			if err != nil {
				return "", false
			}
			if len(data) > 200_000 {
				data = data[:200_000]
			}
			return string(data), true
		}
	}
	return "", false
}

// FromCatalog: only what came from the catalog. One installed some other way
// that shares the id isn't the catalog's to replace.
func FromCatalog(r Record) bool {
	return r.Source.Kind == "catalog" || r.Source.Kind == "builtin"
}

// AutoUpdates reports whether the updater keeps this install current.
func AutoUpdates(r Record) bool {
	return FromCatalog(r) && (r.AutoUpdate == nil || *r.AutoUpdate)
}

// CatalogHasUpdate reports whether the catalog's copy is newer than the
// installed one. A builtin install has no sha, so its version stands in.
func CatalogHasUpdate(entry CatalogEntry, r Record, installedVersion string) bool {
	switch r.Source.Kind {
	case "catalog":
		return r.Source.Sha != entry.Sha
	case "builtin":
		return installedVersion != entry.Manifest.Version
	}
	return false
}
