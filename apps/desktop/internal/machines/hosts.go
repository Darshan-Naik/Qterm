package machines

import (
	"bytes"
	"compress/gzip"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"qterm/internal/fsx"
	"qterm/internal/hostlink"
)

// Hosts is where the host program for each kind of machine comes from. They are
// published with each release rather than carried in the app, which few would
// use: one is downloaded when a machine first needs it, and is taken only if it
// is the very file the app was built with.
type Hosts struct {
	// Dir has them built already, for a dev build: qterm-host-<os>-<arch>.gz.
	Dir string
	// Sums is the list, written when they were built, that the app carries.
	Sums string
	// Cache keeps the ones downloaded.
	Cache string
	// From is where they are published, the file's name to follow.
	From string

	mu     sync.Mutex // one download at a time
	builds map[string]string
}

// hostSum is one file in the list.
type hostSum struct {
	SHA256 string `json:"sha256"`
	// Build is what the program in it calls itself (hostlink.BuildOf).
	Build string `json:"build"`
}

// maxHostFile is several times what one is.
const maxHostFile = 64 << 20

func fileName(kind string) string { return "qterm-host-" + kind + ".gz" }

func (h *Hosts) sum(kind string) (hostSum, bool) {
	raw, err := os.ReadFile(h.Sums)
	if err != nil {
		return hostSum{}, false
	}
	var all map[string]hostSum
	if json.Unmarshal(raw, &all) != nil {
		return hostSum{}, false
	}
	s, ok := all[kind]
	return s, ok && len(s.SHA256) == sha256.Size*2
}

// open gives the host for a kind of machine, downloading it if need be.
func (h *Hosts) open(ctx context.Context, kind string) ([]byte, error) {
	if h.Dir != "" {
		if packed, err := os.ReadFile(filepath.Join(h.Dir, fileName(kind))); err == nil {
			return unpack(packed)
		}
	}
	sum, ok := h.sum(kind)
	if !ok {
		return nil, &Refused{Message: "This build of Qterm has nothing to install on that kind of machine (" + kind + ")."}
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	kept := filepath.Join(h.Cache, sum.SHA256+".gz")
	if packed, err := os.ReadFile(kept); err == nil && sumOf(packed) == sum.SHA256 {
		return unpack(packed)
	}
	packed, err := download(ctx, h.From+fileName(kind))
	if err != nil {
		return nil, err
	}
	if sumOf(packed) != sum.SHA256 {
		return nil, errors.New("What was downloaded for this machine isn't the file this Qterm was made with, so it wasn't used.")
	}
	h.keep(kept, packed)
	return unpack(packed)
}

// keep saves a download, and lets go of those of other versions.
func (h *Hosts) keep(path string, packed []byte) {
	if os.MkdirAll(h.Cache, 0o700) != nil || fsx.WriteFileAtomic(path, packed, 0o600) != nil {
		return
	}
	raw, err := os.ReadFile(h.Sums)
	entries, err2 := os.ReadDir(h.Cache)
	if err != nil || err2 != nil {
		return
	}
	for _, e := range entries {
		if name, ok := strings.CutSuffix(e.Name(), ".gz"); ok && !bytes.Contains(raw, []byte(name)) {
			_ = os.Remove(filepath.Join(h.Cache, e.Name()))
		}
	}
}

func sumOf(b []byte) string {
	s := sha256.Sum256(b)
	return hex.EncodeToString(s[:])
}

func download(ctx context.Context, url string) ([]byte, error) {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Minute)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		if ctx.Err() != nil {
			return nil, ctx.Err()
		}
		return nil, errors.New("Couldn't download what this machine needs. Check this computer's internet connection.")
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("Couldn't download what this machine needs (the server said %s).", res.Status)
	}
	body, err := io.ReadAll(io.LimitReader(res.Body, maxHostFile+1))
	if err != nil {
		return nil, errors.New("The download of what this machine needs was cut short.")
	}
	if len(body) > maxHostFile {
		return nil, errors.New("What was downloaded for this machine is far too large.")
	}
	return body, nil
}

func unpack(packed []byte) ([]byte, error) {
	z, err := gzip.NewReader(bytes.NewReader(packed))
	if err != nil {
		return nil, err
	}
	return io.ReadAll(z)
}

// build is the build this app would put on a machine of that kind, "" when it
// has none for it. Nothing is downloaded to tell.
func (h *Hosts) build(kind string) string {
	h.mu.Lock()
	defer h.mu.Unlock()
	if b, ok := h.builds[kind]; ok {
		return b
	}
	b := ""
	if packed, err := os.ReadFile(filepath.Join(h.Dir, fileName(kind))); h.Dir != "" && err == nil {
		if raw, err := unpack(packed); err == nil {
			b = hostlink.BuildOf(bytes.NewReader(raw))
		}
	} else if sum, ok := h.sum(kind); ok {
		b = sum.Build
	}
	if h.builds == nil {
		h.builds = map[string]string{}
	}
	h.builds[kind] = b
	return b
}
