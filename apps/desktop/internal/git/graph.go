package git

import (
	"strconv"
	"strings"
)

// GraphRef is a decoration attached to a commit (branch, tag, HEAD).
type GraphRef struct {
	Name string `json:"name"`
	Kind string `json:"kind"` // local | remote | tag | head | other
}

// GraphCommit is one row for the commit graph.
type GraphCommit struct {
	Hash      string     `json:"hash"`
	ShortHash string     `json:"shortHash"`
	Author    string     `json:"author"`
	Email     string     `json:"email"`
	TS        int64      `json:"ts"`
	Subject   string     `json:"subject"`
	Parents   []string   `json:"parents"`
	Refs      []GraphRef `json:"refs"`
}

// Graph is a slice of commits plus whether more history exists.
type Graph struct {
	Commits []GraphCommit `json:"commits"`
	HasMore bool          `json:"hasMore"`
	// Head is the checked-out commit; HeadUnpushed says no remote has it yet,
	// so it can still be taken back.
	Head         string `json:"head"`
	HeadUnpushed bool   `json:"headUnpushed"`
}

// maxGraphLimit bounds one page request so "load more" can't ask for the
// whole history of a huge repo at once.
const maxGraphLimit = 5000

// GetGraph returns recent history across branches, remotes, and tags.
func GetGraph(cwd string, limit int) Graph {
	if limit <= 0 {
		limit = 100
	}
	if limit > maxGraphLimit {
		limit = maxGraphLimit
	}
	root, err := findRoot(cwd)
	if err != nil || root == "" {
		return Graph{Commits: []GraphCommit{}}
	}
	sep := "\x1f"
	eol := "\x1e"
	format := strings.Join([]string{"%H", "%h", "%an", "%ae", "%at", "%P", "%D", "%s"}, sep) + eol
	out, _, err := runRead(root, timeoutQuick,
		"log",
		"-n"+strconv.Itoa(limit+1),
		"--date-order",
		"--decorate=full",
		"--pretty=format:"+format,
		"--branches",
		"--remotes",
		"--tags",
		"HEAD",
	)
	if err != nil {
		return Graph{Commits: []GraphCommit{}}
	}
	commits := make([]GraphCommit, 0)
	for _, row := range strings.Split(out, eol) {
		row = strings.TrimSpace(row)
		if row == "" {
			continue
		}
		cols := strings.Split(row, sep)
		if len(cols) < 8 {
			continue
		}
		ts, _ := strconv.ParseInt(cols[4], 10, 64)
		parents := []string{}
		if cols[5] != "" {
			parents = strings.Fields(cols[5])
		}
		commits = append(commits, GraphCommit{
			Hash: cols[0], ShortHash: cols[1], Author: cols[2], Email: cols[3],
			TS: ts * 1000, Subject: cols[7], Parents: parents, Refs: parseGraphRefs(cols[6]),
		})
	}
	hasMore := len(commits) > limit
	if hasMore {
		commits = commits[:limit]
	}
	g := Graph{Commits: commits, HasMore: hasMore}
	if head, _, err := runRead(root, timeoutQuick, "rev-parse", "HEAD"); err == nil {
		g.Head = strings.TrimSpace(head)
		g.HeadUnpushed = headUnpushed(root)
	}
	return g
}

func parseGraphRefs(raw string) []GraphRef {
	if strings.TrimSpace(raw) == "" {
		return []GraphRef{}
	}
	out := make([]GraphRef, 0)
	for _, token := range strings.Split(raw, ", ") {
		token = strings.TrimSpace(token)
		if token == "" {
			continue
		}
		token = strings.TrimPrefix(token, "tag: ")
		switch {
		case token == "HEAD" || strings.HasPrefix(token, "HEAD ->"):
			name := strings.TrimPrefix(token, "HEAD -> ")
			if name == "HEAD" {
				out = append(out, GraphRef{Name: "HEAD", Kind: "head"})
			} else {
				name = strings.TrimPrefix(name, "refs/heads/")
				out = append(out, GraphRef{Name: name, Kind: "local"})
			}
		case strings.HasPrefix(token, "refs/heads/"):
			out = append(out, GraphRef{Name: strings.TrimPrefix(token, "refs/heads/"), Kind: "local"})
		case strings.HasPrefix(token, "refs/remotes/"):
			name := strings.TrimPrefix(token, "refs/remotes/")
			if strings.HasSuffix(name, "/HEAD") {
				continue
			}
			out = append(out, GraphRef{Name: name, Kind: "remote"})
		case strings.HasPrefix(token, "refs/tags/"):
			out = append(out, GraphRef{Name: strings.TrimPrefix(token, "refs/tags/"), Kind: "tag"})
		default:
			out = append(out, GraphRef{Name: token, Kind: "other"})
		}
	}
	return out
}
