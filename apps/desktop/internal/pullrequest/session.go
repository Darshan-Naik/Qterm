package pullrequest

import (
	"encoding/json"
	"fmt"
	"regexp"
	"sort"
	"strconv"
	"strings"
)

// SessionPRs is what a session's Changes section shows: the checked-out
// branch's PR (unless closed) and the other PRs the session opened.
type SessionPRs struct {
	Available bool     `json:"available"`
	Branch    *Summary `json:"branch"`
	// BranchRaised is set when the session opened the branch's PR itself.
	BranchRaised bool `json:"branchRaised"`
	// Others are the session's other PRs in the same repository, newest first.
	Others []Summary `json:"others"`
	Reason string    `json:"reason,omitempty"`
}

var prURL = regexp.MustCompile(`^https?://[^/]+/([^/]+)/([^/]+)/pull/(\d+)`)

// parsePRURL is a PR link's "owner/name" (lowercase) and number.
func parsePRURL(url string) (string, int, bool) {
	m := prURL.FindStringSubmatch(strings.TrimSpace(url))
	if m == nil {
		return "", 0, false
	}
	n, err := strconv.Atoi(m[3])
	if err != nil || n <= 0 {
		return "", 0, false
	}
	return strings.ToLower(m[1] + "/" + m[2]), n, true
}

// otherNumbers is the raised PRs in repo, minus the branch's, newest first.
func otherNumbers(raised []string, repo string, skip int) []int {
	seen := map[int]bool{}
	out := []int{}
	for _, u := range raised {
		r, n, ok := parsePRURL(u)
		if !ok || n == skip || seen[n] || (repo != "" && r != repo) {
			continue
		}
		seen[n] = true
		out = append(out, n)
	}
	sort.Sort(sort.Reverse(sort.IntSlice(out)))
	return out
}

// maxOthers bounds one batched read; a session rarely opens more.
const maxOthers = 20

// SessionPRs reads the branch's PR and the session's other PRs (one batched
// GraphQL call for those, cached like a list).
func (s *Service) SessionPRs(cwd string, raised []string) SessionPRs {
	out := SessionPRs{Others: []Summary{}}
	if strings.TrimSpace(cwd) == "" {
		return out
	}
	branch := s.BranchPR(cwd)
	if !branch.Available {
		out.Reason = branch.Reason
		return out
	}
	out.Available = true
	repo := ""
	skip := 0
	if pr := branch.PR; pr != nil && pr.State != "closed" {
		out.Branch = pr
		skip = pr.Number
		if r, _, ok := parsePRURL(pr.URL); ok {
			repo = r
		}
		for _, u := range raised {
			if _, n, ok := parsePRURL(u); ok && n == pr.Number {
				out.BranchRaised = true
			}
		}
	}
	if len(raised) == 0 {
		return out
	}
	ref, err := s.repo(cwd)
	if err != nil {
		return out
	}
	if repo == "" {
		repo = strings.ToLower(ref.Owner + "/" + ref.Name)
	}
	nums := otherNumbers(raised, repo, skip)
	if len(nums) > maxOthers {
		nums = nums[:maxOthers]
	}
	if len(nums) == 0 {
		return out
	}
	found := s.summaries(cwd, ref, nums)
	for _, n := range nums {
		if sum, ok := found[n]; ok {
			out.Others = append(out.Others, sum)
		} else {
			out.Others = append(out.Others, Summary{Number: n, State: "open", Checks: "none"})
		}
	}
	return out
}

type gqlSummary struct {
	Number      int    `json:"number"`
	Title       string `json:"title"`
	URL         string `json:"url"`
	State       string `json:"state"`
	IsDraft     bool   `json:"isDraft"`
	HeadRefName string `json:"headRefName"`
	BaseRefName string `json:"baseRefName"`
	Commits     struct {
		Nodes []struct {
			Commit struct {
				StatusCheckRollup *struct {
					State string `json:"state"`
				} `json:"statusCheckRollup"`
			} `json:"commit"`
		} `json:"nodes"`
	} `json:"commits"`
}

// summaries reads several PRs by number in one GraphQL call. Keyed with each
// number so a write to any of them drops the answer.
func (s *Service) summaries(cwd string, repo repoRef, nums []int) map[int]Summary {
	var key strings.Builder
	key.WriteString("summaries")
	for _, n := range nums {
		key.WriteString("|#" + strconv.Itoa(n))
	}
	key.WriteString("|" + cwd)
	v := s.cache.do(key.String(), ttlList, false, func() (any, bool) {
		var q strings.Builder
		q.WriteString("query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) {")
		for _, n := range nums {
			fmt.Fprintf(&q, " p%d: pullRequest(number: %d) { number title url state isDraft headRefName baseRefName commits(last: 1) { nodes { commit { statusCheckRollup { state } } } } }", n, n)
		}
		q.WriteString(" } }")
		r := s.graphql(cwd, repo, q.String(), map[string]string{"owner": repo.Owner, "name": repo.Name}, nil)
		found, ok := parseSummaries(r.Stdout)
		return found, ok && r.Code == 0
	})
	return v.(map[int]Summary)
}

// parseSummaries keeps whatever PRs came back; a missing one (deleted, no
// access) is just left out.
func parseSummaries(stdout string) (map[int]Summary, bool) {
	var body struct {
		Data struct {
			Repository map[string]*gqlSummary `json:"repository"`
		} `json:"data"`
	}
	found := map[int]Summary{}
	if err := json.Unmarshal([]byte(stdout), &body); err != nil {
		return found, false
	}
	for _, raw := range body.Data.Repository {
		if raw == nil || raw.Number == 0 {
			continue
		}
		checks := "none"
		if len(raw.Commits.Nodes) > 0 {
			if roll := raw.Commits.Nodes[0].Commit.StatusCheckRollup; roll != nil {
				switch roll.State {
				case "SUCCESS":
					checks = "passing"
				case "FAILURE", "ERROR":
					checks = "failing"
				default:
					checks = "pending"
				}
			}
		}
		found[raw.Number] = Summary{
			Number: raw.Number, Title: raw.Title, URL: raw.URL, State: toState(raw.State, raw.IsDraft),
			Checks: checks, HeadRefName: raw.HeadRefName, BaseRefName: raw.BaseRefName,
		}
	}
	return found, true
}
