package appext

import (
	"strings"

	"qterm/internal/pullrequest"
)

// Extensions read pull requests through the app's PR service, so they share
// its cache and its short error lines.

func fromSummary(s pullrequest.Summary, author, updatedAt string) PullRequest {
	return PullRequest{
		Number:      s.Number,
		Title:       s.Title,
		URL:         s.URL,
		State:       s.State,
		Checks:      s.Checks,
		IsDraft:     s.State == "draft",
		HeadRefName: s.HeadRefName,
		BaseRefName: s.BaseRefName,
		Author:      author,
		UpdatedAt:   updatedAt,
	}
}

// ListPullRequests is the newest PRs in a state, or those matching query.
// Open ones named in include are listed however old they are.
func ListPullRequests(projectPath, query, state string, include []int) PullRequestList {
	l := pullrequest.Default().ListPRs(projectPath, query, state, false)
	if l.Available && state != "closed" && strings.TrimSpace(query) == "" {
		l = pullrequest.Default().WithOpen(projectPath, l, include)
	}
	out := PullRequestList{Available: l.Available, PRs: make([]PullRequest, 0, len(l.PRs)), More: l.More, Reason: l.Reason}
	for _, it := range l.PRs {
		out.PRs = append(out.PRs, fromSummary(it.Summary, it.Author, it.UpdatedAt))
	}
	return out
}

// PullRequestForBranch is the PR for the checked-out branch, any state.
func PullRequestForBranch(projectPath string) (available bool, pr *PullRequest) {
	l := pullrequest.Default().LookupBranch(projectPath, false)
	if l.PR == nil {
		return l.Available, nil
	}
	p := fromSummary(*l.PR, "", "")
	return true, &p
}
