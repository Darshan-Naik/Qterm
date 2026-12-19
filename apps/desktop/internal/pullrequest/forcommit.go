package pullrequest

import (
	"encoding/json"
	"strings"
	"time"
)

// A commit's pull request rarely changes; its state (merged, closed) is what
// can, and a blame hover tolerates a few minutes of drift.
const ttlCommitPR = 10 * time.Minute

type ghCommitPull struct {
	Number   int    `json:"number"`
	Title    string `json:"title"`
	HTMLURL  string `json:"html_url"`
	State    string `json:"state"`
	Draft    bool   `json:"draft"`
	MergedAt string `json:"merged_at"`
	Head     struct {
		Ref string `json:"ref"`
	} `json:"head"`
	Base struct {
		Ref string `json:"ref"`
	} `json:"base"`
}

// ForCommit finds the pull request a commit came in with: one that holds it,
// or whose merge or squash made it. PR is nil when there is none.
func (s *Service) ForCommit(cwd, sha string) Lookup {
	sha = strings.TrimSpace(sha)
	if !isCommitHash(sha) {
		return Lookup{Reason: "Not a commit."}
	}
	v := s.cache.do("commitpr|"+sha+"|"+cwd, ttlCommitPR, false, func() (any, bool) {
		repo, err := s.repo(cwd)
		if err != nil {
			return Lookup{Reason: err.Error()}, false
		}
		r := s.api(cwd, repo, "repos/"+repo.Owner+"/"+repo.Name+"/commits/"+sha+"/pulls")
		if r.Code != 0 {
			// A commit GitHub hasn't seen (not pushed) has no pull request.
			if strings.Contains(r.Stderr, "HTTP 422") || strings.Contains(r.Stderr, "HTTP 404") {
				return Lookup{Available: true}, true
			}
			return Lookup{Reason: errText(r)}, false
		}
		l, ok := parseCommitPulls(r.Stdout)
		return l, ok
	})
	return v.(Lookup)
}

// parseCommitPulls prefers a merged pull request (the one that brought the
// commit in), then the first listed.
func parseCommitPulls(stdout string) (Lookup, bool) {
	var raw []ghCommitPull
	if err := json.Unmarshal([]byte(stdout), &raw); err != nil {
		return Lookup{Reason: "Could not read pull requests."}, false
	}
	if len(raw) == 0 {
		return Lookup{Available: true}, true
	}
	pick := raw[0]
	for _, p := range raw {
		if p.MergedAt != "" {
			pick = p
			break
		}
	}
	state := "open"
	switch {
	case pick.MergedAt != "":
		state = "merged"
	case pick.State == "closed":
		state = "closed"
	case pick.Draft:
		state = "draft"
	}
	return Lookup{Available: true, PR: &Summary{
		Number: pick.Number, Title: pick.Title, URL: pick.HTMLURL, State: state, Checks: "none",
		HeadRefName: pick.Head.Ref, BaseRefName: pick.Base.Ref,
	}}, true
}
