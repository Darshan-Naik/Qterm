package pullrequest

import (
	"encoding/json"
	"strconv"
	"strings"
)

// Every write drops the PR's cached answers so the next read is GitHub's.

func (s *Service) done(number int, r ActionResult) ActionResult {
	s.invalidate(number)
	return r
}

func toAction(r Result) ActionResult {
	if r.Code != 0 {
		return ActionResult{Error: errText(r)}
	}
	return ActionResult{OK: true}
}

func (s *Service) AddComment(cwd string, number int, body string) ActionResult {
	body = strings.TrimSpace(body)
	if body == "" {
		return ActionResult{Error: "Write a comment first."}
	}
	return s.done(number, toAction(s.gh(cwd, "pr", "comment", strconv.Itoa(number), "--body", body)))
}

// CommentOnLine posts a review comment on one line, on either side of the diff.
func (s *Service) CommentOnLine(cwd string, number int, t LineCommentTarget, body string) ActionResult {
	body = strings.TrimSpace(body)
	if body == "" {
		return ActionResult{Error: "Write a comment first."}
	}
	if t.CommitID == "" {
		if d := s.cachedDetail(cwd, number); d != nil {
			t.CommitID = d.HeadOid
		}
	}
	if strings.TrimSpace(t.Path) == "" || t.Line <= 0 || strings.TrimSpace(t.CommitID) == "" {
		return ActionResult{Error: "Pick a line to comment on."}
	}
	repo, err := s.repo(cwd)
	if err != nil {
		return ActionResult{Error: err.Error()}
	}
	side := "RIGHT"
	if t.Side == "left" {
		side = "LEFT"
	}
	r := s.api(cwd, repo,
		"repos/"+repo.Owner+"/"+repo.Name+"/pulls/"+strconv.Itoa(number)+"/comments",
		"-f", "body="+body,
		"-f", "commit_id="+t.CommitID,
		"-f", "path="+t.Path,
		"-F", "line="+strconv.Itoa(t.Line),
		"-f", "side="+side,
	)
	return s.done(number, toAction(r))
}

func (s *Service) ReplyToThread(cwd string, number int, threadID, body string) ActionResult {
	body = strings.TrimSpace(body)
	if body == "" || threadID == "" {
		return ActionResult{Error: "Write a reply first."}
	}
	repo, err := s.repo(cwd)
	if err != nil {
		return ActionResult{Error: err.Error()}
	}
	r := s.graphql(cwd, repo, `mutation($threadId: ID!, $body: String!) {
  addPullRequestReviewThreadReply(input: { pullRequestReviewThreadId: $threadId, body: $body }) { comment { id } }
}`, map[string]string{"threadId": threadID, "body": body}, nil)
	return s.done(number, graphqlAction(r))
}

func (s *Service) SetThreadResolved(cwd string, number int, threadID string, resolved bool) ActionResult {
	repo, err := s.repo(cwd)
	if err != nil {
		return ActionResult{Error: err.Error()}
	}
	m := "unresolveReviewThread"
	if resolved {
		m = "resolveReviewThread"
	}
	r := s.graphql(cwd, repo, `mutation($threadId: ID!) { `+m+`(input: { threadId: $threadId }) { thread { id } } }`,
		map[string]string{"threadId": threadID}, nil)
	return s.done(number, graphqlAction(r))
}

// EditComment rewrites a top-level ("issue") or review comment.
func (s *Service) EditComment(cwd string, number int, commentID, kind, body string) ActionResult {
	body = strings.TrimSpace(body)
	if body == "" {
		return ActionResult{Error: "A comment can’t be empty."}
	}
	repo, err := s.repo(cwd)
	if err != nil {
		return ActionResult{Error: err.Error()}
	}
	q := `mutation($id: ID!, $body: String!) { updateIssueComment(input: { id: $id, body: $body }) { issueComment { id } } }`
	if kind == "review-comment" {
		q = `mutation($id: ID!, $body: String!) { updatePullRequestReviewComment(input: { pullRequestReviewCommentId: $id, body: $body }) { pullRequestReviewComment { id } } }`
	}
	return s.done(number, graphqlAction(s.graphql(cwd, repo, q, map[string]string{"id": commentID, "body": body}, nil)))
}

func (s *Service) DeleteComment(cwd string, number int, commentID, kind string) ActionResult {
	repo, err := s.repo(cwd)
	if err != nil {
		return ActionResult{Error: err.Error()}
	}
	q := `mutation($id: ID!) { deleteIssueComment(input: { id: $id }) { clientMutationId } }`
	if kind == "review-comment" {
		q = `mutation($id: ID!) { deletePullRequestReviewComment(input: { id: $id }) { clientMutationId } }`
	}
	return s.done(number, graphqlAction(s.graphql(cwd, repo, q, map[string]string{"id": commentID}, nil)))
}

func (s *Service) SetReaction(cwd string, number int, commentID, content string, on bool) ActionResult {
	if !reactionContents[content] {
		return ActionResult{Error: "Unknown reaction."}
	}
	repo, err := s.repo(cwd)
	if err != nil {
		return ActionResult{Error: err.Error()}
	}
	m := "removeReaction"
	if on {
		m = "addReaction"
	}
	r := s.graphql(cwd, repo, `mutation($id: ID!, $content: ReactionContent!) { `+m+`(input: { subjectId: $id, content: $content }) { subject { id } } }`,
		map[string]string{"id": commentID, "content": content}, nil)
	return s.done(number, graphqlAction(r))
}

func (s *Service) SubmitReview(cwd string, number int, verdict, body string) ActionResult {
	flag := "--comment"
	switch verdict {
	case "approve":
		flag = "--approve"
	case "request-changes":
		flag = "--request-changes"
	}
	args := []string{"pr", "review", strconv.Itoa(number), flag}
	if strings.TrimSpace(body) != "" {
		args = append(args, "--body", body)
	}
	return s.done(number, toAction(s.gh(cwd, args...)))
}

func (s *Service) MarkReady(cwd string, number int) ActionResult {
	return s.done(number, toAction(s.gh(cwd, "pr", "ready", strconv.Itoa(number))))
}

// UpdateBranch merges the base into the PR branch on GitHub. expected_head_sha
// makes GitHub refuse if the branch moved since the panel loaded it.
func (s *Service) UpdateBranch(cwd string, number int, headOid string) ActionResult {
	repo, err := s.repo(cwd)
	if err != nil {
		return ActionResult{Error: err.Error()}
	}
	args := []string{"-X", "PUT", "repos/" + repo.Owner + "/" + repo.Name + "/pulls/" + strconv.Itoa(number) + "/update-branch"}
	if isCommitHash(headOid) {
		args = append(args, "-f", "expected_head_sha="+headOid)
	}
	return s.done(number, toAction(s.api(cwd, repo, args...)))
}

var mergeFlags = map[string]string{"merge": "--merge", "squash": "--squash", "rebase": "--rebase"}

// Merge re-reads the merge state first (the panel's copy can be old) and
// never passes --admin. With Auto it turns on auto-merge instead.
func (s *Service) Merge(cwd string, number int, opts MergeOptions) ActionResult {
	flag, ok := mergeFlags[opts.Method]
	if !ok {
		flag = "--squash"
	}
	n := strconv.Itoa(number)
	if opts.Auto {
		return s.done(number, toAction(s.gh(cwd, "pr", "merge", n, flag, "--auto")))
	}
	view := s.gh(cwd, "pr", "view", n, "--json", "state,isDraft,mergeable,mergeStateStatus,reviewDecision,statusCheckRollup,headRefName,isCrossRepository")
	if view.Code != 0 {
		return ActionResult{Error: errText(view)}
	}
	var facts struct {
		mergeFacts
		HeadRefName       string `json:"headRefName"`
		IsCrossRepository bool   `json:"isCrossRepository"`
	}
	if json.Unmarshal([]byte(view.Stdout), &facts) != nil {
		return ActionResult{Error: "Could not read the merge state."}
	}
	if reason := mergeBlock(facts.mergeFacts); reason != "" {
		s.invalidate(number)
		return ActionResult{Error: reason}
	}
	args := []string{"pr", "merge", n, flag}
	if isCommitHash(opts.HeadOid) {
		args = append(args, "--match-head-commit", opts.HeadOid)
	}
	res := toAction(s.gh(cwd, args...))
	if !res.OK || !opts.DeleteBranch {
		return s.done(number, res)
	}
	// Remote branch only: gh's --delete-branch also switches the local
	// checkout, which may be an agent's worktree.
	if facts.IsCrossRepository {
		res.Note = "Merged. The branch is in a fork, so it was kept."
		return s.done(number, res)
	}
	if repo, err := s.repo(cwd); err != nil {
		res.Note = "Merged. Couldn’t delete the branch."
	} else if r := s.api(cwd, repo, "-X", "DELETE", "repos/"+repo.Owner+"/"+repo.Name+"/git/refs/heads/"+facts.HeadRefName); r.Code != 0 && !strings.Contains(r.Stderr+r.Stdout, "Reference does not exist") {
		res.Note = "Merged. Couldn’t delete the branch."
	}
	return s.done(number, res)
}

func (s *Service) DisableAutoMerge(cwd string, number int) ActionResult {
	return s.done(number, toAction(s.gh(cwd, "pr", "merge", strconv.Itoa(number), "--disable-auto")))
}

// RerunFailed re-runs a workflow run's failed jobs.
func (s *Service) RerunFailed(cwd string, number int, runID string) ActionResult {
	if !isDigits(runID) {
		return ActionResult{Error: "Only GitHub Actions checks can be re-run here."}
	}
	return s.done(number, toAction(s.gh(cwd, "run", "rerun", runID, "--failed")))
}

func isCommitHash(v string) bool {
	if len(v) < 7 || len(v) > 64 {
		return false
	}
	for _, c := range v {
		if !(c >= '0' && c <= '9' || c >= 'a' && c <= 'f' || c >= 'A' && c <= 'F') {
			return false
		}
	}
	return true
}

func isDigits(v string) bool {
	if v == "" {
		return false
	}
	for _, c := range v {
		if c < '0' || c > '9' {
			return false
		}
	}
	return true
}
