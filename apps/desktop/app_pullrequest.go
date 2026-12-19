package main

import (
	"fmt"
	"strings"

	"qterm/internal/agentcli/core"
	"qterm/internal/config"
	"qterm/internal/pullrequest"
	"qterm/internal/sessionhandoff"
)

// Pull requests go through gh (internal/pullrequest), which caches reads per
// PR and drops them on every write. force=true skips a fresh cached answer.

func prs() *pullrequest.Service { return pullrequest.Default() }

func (a *App) LookupPullRequest(path string, force bool) pullrequest.Lookup {
	return prs().LookupBranch(path, force)
}

// pullRequestForCommitIn is the PR a commit in a project came in with, in
// any state (extensions' pullRequests.forCommit).
func (a *App) pullRequestForCommitIn(projectID, sha string) pullrequest.Lookup {
	p, ok := a.projects.Get(strings.TrimSpace(projectID))
	if !ok {
		return pullrequest.Lookup{Reason: "No such project."}
	}
	return prs().ForCommit(p.Path, sha)
}

func (a *App) ListPullRequests(path, query, state string, force bool) pullrequest.List {
	return prs().ListPRs(path, query, state, force)
}

func (a *App) GetPullRequestDetail(path string, number int, force bool) pullrequest.DetailResult {
	return prs().GetDetail(path, number, force)
}

func (a *App) ListPullRequestThreads(path string, number int) pullrequest.ThreadsResult {
	return prs().ListReviewThreads(path, number)
}

func (a *App) GetPullRequestHeadCommit(path string, number int) string {
	return prs().HeadCommit(path, number)
}

// GetPullRequestDiff serves one file (or all when file is "") from the PR's
// patch, read once per head commit.
func (a *App) GetPullRequestDiff(path string, number int, file, head string) pullrequest.DiffResult {
	return prs().GetDiff(path, number, file, head)
}

func (a *App) GetPullRequestCheckLog(path, jobID string) pullrequest.CheckLogResult {
	return prs().CheckLog(path, jobID)
}

func (a *App) RerunPullRequestChecks(path string, number int, runID string) pullrequest.ActionResult {
	return prs().RerunFailed(path, number, runID)
}

func (a *App) CommentPullRequest(path string, number int, body string) pullrequest.ActionResult {
	return prs().AddComment(path, number, body)
}

func (a *App) CommentPullRequestLine(path string, number int, target pullrequest.LineCommentTarget, body string) pullrequest.ActionResult {
	return prs().CommentOnLine(path, number, target, body)
}

func (a *App) ReplyPullRequestThread(path string, number int, threadID, body string) pullrequest.ActionResult {
	return prs().ReplyToThread(path, number, threadID, body)
}

func (a *App) ResolvePullRequestThread(path string, number int, threadID string, resolved bool) pullrequest.ActionResult {
	return prs().SetThreadResolved(path, number, threadID, resolved)
}

func (a *App) EditPullRequestComment(path string, number int, commentID, kind, body string) pullrequest.ActionResult {
	return prs().EditComment(path, number, commentID, kind, body)
}

func (a *App) DeletePullRequestComment(path string, number int, commentID, kind string) pullrequest.ActionResult {
	return prs().DeleteComment(path, number, commentID, kind)
}

func (a *App) ReactPullRequestComment(path string, number int, commentID, content string, on bool) pullrequest.ActionResult {
	return prs().SetReaction(path, number, commentID, content, on)
}

func (a *App) ReviewPullRequest(path string, number int, verdict, body string) pullrequest.ActionResult {
	return prs().SubmitReview(path, number, verdict, body)
}

func (a *App) MarkPullRequestReady(path string, number int) pullrequest.ActionResult {
	return prs().MarkReady(path, number)
}

func (a *App) UpdatePullRequestBranch(path string, number int, headOid string) pullrequest.ActionResult {
	return prs().UpdateBranch(path, number, headOid)
}

func (a *App) MergePullRequest(path string, number int, opts pullrequest.MergeOptions) pullrequest.ActionResult {
	return prs().Merge(path, number, opts)
}

func (a *App) DisablePullRequestAutoMerge(path string, number int) pullrequest.ActionResult {
	return prs().DisableAutoMerge(path, number)
}

func (a *App) PullRequestCreateDefaults(path string) pullrequest.CreateDefaults {
	return prs().CreateDefaults(path)
}

func (a *App) CreatePullRequest(path string, opts pullrequest.CreateOptions) pullrequest.ActionResult {
	return prs().Create(path, opts)
}

// PullRequestForCommit is the pull request a commit came in with; PR is nil
// when there is none.
func (a *App) PullRequestForCommit(path, sha string) pullrequest.Lookup {
	return prs().ForCommit(path, sha)
}

// PullRequestBrief builds the hand-off text for the agent: kind "checks"
// (failing checks and their log tails) or "review" (unresolved threads).
func (a *App) PullRequestBrief(path string, number int, kind string) pullrequest.BriefResult {
	if kind == "review" {
		return prs().ReviewBrief(path, number)
	}
	return prs().ChecksBrief(path, number)
}

// SessionPullRequest returns the branch's PR only when this session raised it.
// Every session of a project shares the same branch, so flagging by branch
// alone would mark unrelated sessions.
func (a *App) SessionPullRequest(sessionID string) pullrequest.Lookup {
	meta, ok := a.sessionMeta(sessionID)
	if !ok || meta.Archived || strings.TrimSpace(meta.Cwd) == "" {
		return pullrequest.Lookup{}
	}
	raised := a.sessionRaisedPRs(meta)
	if len(raised) == 0 {
		return pullrequest.Lookup{}
	}
	lookup := prs().BranchPR(meta.Cwd)
	if lookup.PR == nil || !matchesRaisedPRURL(raised, lookup.PR.URL) {
		return pullrequest.Lookup{}
	}
	return lookup
}

// SessionPullRequests is the session inspector's view: the checked-out
// branch's PR, whoever opened it, plus the other PRs the session opened.
func (a *App) SessionPullRequests(sessionID string) pullrequest.SessionPRs {
	meta, ok := a.sessionMeta(sessionID)
	if !ok || meta.Archived || strings.TrimSpace(meta.Cwd) == "" {
		return pullrequest.SessionPRs{Others: []pullrequest.Summary{}}
	}
	return prs().SessionPRs(meta.Cwd, a.sessionRaisedPRs(meta))
}

// sessionRaisedPRs is the PR links the session's agent opened, read from its
// transcript when the agent's provider can tell.
func (a *App) sessionRaisedPRs(meta config.SessionMeta) []string {
	if strings.TrimSpace(meta.AgentSessionID) == "" {
		return nil
	}
	provider, ok := a.chatProvider(sessionAdapterID(meta.AdapterID, meta.AgentCLI))
	if !ok {
		return nil
	}
	linker, ok := core.AsPullRequestLinker(provider)
	if !ok {
		return nil
	}
	return linker.PullRequestURLs(a.chatCwd(meta), meta.AgentSessionID)
}

func samePullRequestURL(a, b string) bool {
	na := strings.TrimRight(strings.ToLower(strings.TrimSpace(a)), "/")
	nb := strings.TrimRight(strings.ToLower(strings.TrimSpace(b)), "/")
	return na != "" && na == nb
}

func matchesRaisedPRURL(urls []string, target string) bool {
	for _, u := range urls {
		if samePullRequestURL(u, target) {
			return true
		}
	}
	return false
}

// DeliverPRBrief hands a PR brief to an agent session. It is the one place PR
// briefs reach an agent: stored like a hand-off, then the session is told to
// read it, so a multi-line brief never goes through the terminal as typing.
func (a *App) DeliverPRBrief(sessionID, text string) error {
	sessionID = strings.TrimSpace(sessionID)
	if strings.TrimSpace(text) == "" {
		return fmt.Errorf("Nothing to send.")
	}
	meta, ok := a.sessionMeta(sessionID)
	if !ok || meta.Archived {
		return fmt.Errorf("Focus an agent session first.")
	}
	if meta.Kind != "agent" && meta.AdapterID == "" && meta.AgentCLI == "" {
		return fmt.Errorf("Focus an agent session first.")
	}
	if a.handoffs == nil {
		return fmt.Errorf("The app is not ready.")
	}
	id, err := a.handoffs.Create(sessionID, text)
	if err != nil {
		return err
	}
	return a.submitPrompt(sessionID, sessionhandoff.ReadToolPrompt(id, pullrequest.BriefPrompt))
}
