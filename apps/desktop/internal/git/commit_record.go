package git

import (
	"strconv"
	"strings"
)

// CommitRecord is one commit in full: message, author, time and the files it
// changed. URL is its page on the remote when that is a known web host.
type CommitRecord struct {
	Hash    string       `json:"hash"`
	Subject string       `json:"subject"`
	Body    string       `json:"body"`
	Author  string       `json:"author"`
	Email   string       `json:"email"`
	TS      int64        `json:"ts"`
	Parent  string       `json:"parent"`
	Files   []CommitFile `json:"files"`
	URL     string       `json:"url,omitempty"`
}

// ReadCommitRecord reads one commit. nil when it isn't one.
func ReadCommitRecord(path, hash string) *CommitRecord {
	d := GetCommitDetail(path, hash)
	if !d.OK {
		return nil
	}
	root, err := findRoot(path)
	if err != nil || root == "" {
		return nil
	}
	out, _, err := runRead(root, timeoutQuick, "show", "-s", "--format=%an%x00%ae%x00%at%x00%s", d.Hash)
	if err != nil {
		return nil
	}
	parts := strings.SplitN(strings.TrimRight(out, "\n"), "\x00", 4)
	for len(parts) < 4 {
		parts = append(parts, "")
	}
	ts, _ := strconv.ParseInt(strings.TrimSpace(parts[2]), 10, 64)
	info := &CommitRecord{
		Hash: d.Hash, Subject: parts[3], Body: d.Body, Author: parts[0], Email: parts[1],
		TS: ts, Parent: d.Parent, Files: d.Files,
	}
	if remote, _, err := runRead(root, timeoutQuick, "remote", "get-url", "origin"); err == nil {
		if web := remoteWebURL(strings.TrimSpace(remote)); web != "" {
			info.URL = web + "/commit/" + d.Hash
		}
	}
	return info
}
