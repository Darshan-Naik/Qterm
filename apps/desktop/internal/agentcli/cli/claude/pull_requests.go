package claude

import (
	"bufio"
	"bytes"
	"encoding/json"
	"os"
	"sync"
	"time"
)

// Which pull requests a session raised. The CLI appends a record to the
// session's transcript when it creates one:
//
//	{"type":"pr-link","prNumber":2061,"prUrl":"https://…/pull/2061",…}
//
// That record links a specific session to a PR; the branch alone is shared by
// every session in the project.

type prLinkCacheEntry struct {
	modTime time.Time
	size    int64
	urls    []string
}

var (
	prLinkMu    sync.Mutex
	prLinkCache = map[string]prLinkCacheEntry{}
)

// PullRequestURLs returns the PR URLs recorded in this session's transcript.
func (chatProvider) PullRequestURLs(cwd, resumeID string) []string {
	path := transcriptPath(cwd, resumeID)
	if path == "" {
		return nil
	}
	info, err := os.Stat(path)
	if err != nil {
		return nil
	}
	prLinkMu.Lock()
	if hit, ok := prLinkCache[path]; ok && hit.modTime.Equal(info.ModTime()) && hit.size == info.Size() {
		out := append([]string(nil), hit.urls...)
		prLinkMu.Unlock()
		return out
	}
	prLinkMu.Unlock()

	urls := scanTranscriptPRLinks(path)

	prLinkMu.Lock()
	prLinkCache[path] = prLinkCacheEntry{
		modTime: info.ModTime(),
		size:    info.Size(),
		urls:    append([]string(nil), urls...),
	}
	prLinkMu.Unlock()
	return urls
}

var prLinkNeedle = []byte(`"pr-link"`)

func scanTranscriptPRLinks(path string) []string {
	f, err := os.Open(path)
	if err != nil {
		return nil
	}
	defer f.Close()

	var urls []string
	seen := map[string]struct{}{}
	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 0, 64*1024), 16*1024*1024)
	for sc.Scan() {
		line := sc.Bytes()
		if !bytes.Contains(line, prLinkNeedle) {
			continue
		}
		var rec struct {
			Type  string `json:"type"`
			PRURL string `json:"prUrl"`
		}
		if json.Unmarshal(line, &rec) != nil || rec.Type != "pr-link" || rec.PRURL == "" {
			continue
		}
		if _, dup := seen[rec.PRURL]; dup {
			continue
		}
		seen[rec.PRURL] = struct{}{}
		urls = append(urls, rec.PRURL)
	}
	return urls
}
