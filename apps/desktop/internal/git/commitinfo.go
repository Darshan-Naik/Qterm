package git

import (
	"regexp"
	"strconv"
	"strings"
)

// CommitInfo is one commit in full, for a blame hover.
type CommitInfo struct {
	OK      bool   `json:"ok"`
	Hash    string `json:"hash"`
	Author  string `json:"author"`
	Email   string `json:"email"`
	TS      int64  `json:"ts"` // unix ms
	Subject string `json:"subject"`
	Body    string `json:"body"`
	// URL is the commit's web page when origin is a known web host.
	URL string `json:"url,omitempty"`
}

// GetCommitInfo reads a commit's author, time and whole message.
func GetCommitInfo(path, hash string) CommitInfo {
	hash = strings.TrimSpace(hash)
	if !commitHashRE.MatchString(hash) {
		return CommitInfo{}
	}
	root, err := findRoot(path)
	if err != nil || root == "" {
		return CommitInfo{}
	}
	const sep = "\x1f"
	out, _, err := runRead(root, timeoutQuick, "show", "-s", "--format=%H"+sep+"%an"+sep+"%ae"+sep+"%at"+sep+"%s"+sep+"%b", hash)
	if err != nil {
		return CommitInfo{}
	}
	parts := strings.SplitN(out, sep, 6)
	if len(parts) < 6 {
		return CommitInfo{}
	}
	at, _ := strconv.ParseInt(strings.TrimSpace(parts[3]), 10, 64)
	info := CommitInfo{
		OK:      true,
		Hash:    strings.TrimSpace(parts[0]),
		Author:  parts[1],
		Email:   parts[2],
		TS:      at * 1000,
		Subject: parts[4],
		Body:    strings.TrimSpace(parts[5]),
	}
	if remote, _, err := runRead(root, timeoutQuick, "remote", "get-url", "origin"); err == nil {
		if web := remoteWebURL(strings.TrimSpace(remote)); web != "" {
			info.URL = web + "/commit/" + info.Hash
		}
	}
	return info
}

var (
	httpsRemote = regexp.MustCompile(`^https?://(?:[^@/]+@)?([^/]+)/(.+?)(?:\.git)?/?$`)
	sshURL      = regexp.MustCompile(`^ssh://(?:[^@/]+@)?([^/:]+)(?::\d+)?/(.+?)(?:\.git)?/?$`)
	scpRemote   = regexp.MustCompile(`^[^@/]+@([^:/]+):(.+?)(?:\.git)?/?$`)
)

// remoteWebURL is a remote's address as a web page (https://host/owner/repo),
// from an https remote or an ssh one.
func remoteWebURL(remote string) string {
	for _, re := range []*regexp.Regexp{httpsRemote, sshURL, scpRemote} {
		if m := re.FindStringSubmatch(remote); m != nil {
			return "https://" + m[1] + "/" + m[2]
		}
	}
	return ""
}
