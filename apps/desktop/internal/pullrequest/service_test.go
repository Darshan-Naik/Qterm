package pullrequest

import (
	"strings"
	"testing"
)

const viewJSON = `{"number":7,"title":"Add thing","url":"https://github.com/o/r/pull/7","state":"OPEN","isDraft":false,
"headRefName":"feat/x","baseRefName":"main","statusCheckRollup":[
 {"__typename":"CheckRun","name":"test","status":"COMPLETED","conclusion":"FAILURE","detailsUrl":"https://github.com/o/r/actions/runs/11/job/22"},
 {"__typename":"StatusContext","context":"ci/legacy","state":"SUCCESS","targetUrl":"https://ci.example/1"}],
"body":"Hello","author":{"login":"me"},"createdAt":"2026-01-01T00:00:00Z","updatedAt":"2026-01-02T00:00:00Z",
"additions":3,"deletions":1,"headRefOid":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","baseRefOid":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
"mergeable":"MERGEABLE","mergeStateStatus":"UNSTABLE","reviewDecision":"REVIEW_REQUIRED",
"labels":[{"name":"bug"}],"reviewRequests":[{"login":"rev"}],"files":[{"path":"a.go","additions":3,"deletions":1}],
"comments":[{"id":"IC_1","author":{"login":"rev"},"body":"looks ok","createdAt":"2026-01-01T00:00:00Z","url":"u"}],
"reviews":[{"id":"R1","author":{"login":"rev"},"body":"","state":"COMMENTED","submittedAt":"x"},{"id":"R2","author":{"login":"rev"},"body":"pls fix","state":"CHANGES_REQUESTED","submittedAt":"x"}]}`

const extrasJSON = `{"data":{"viewer":{"login":"me"},"repository":{"viewerPermission":"WRITE","mergeCommitAllowed":false,
"squashMergeAllowed":true,"rebaseMergeAllowed":true,"autoMergeAllowed":true,"deleteBranchOnMerge":false,"viewerDefaultMergeMethod":"SQUASH",
"pullRequest":{"viewerDidAuthor":true,"viewerCanUpdateBranch":true,"isCrossRepository":false,"autoMergeRequest":null,
"reviewThreads":{"nodes":[{"id":"T1","isResolved":false,"isOutdated":false,"path":"a.go","line":12,"originalLine":10,"diffSide":"RIGHT",
"viewerCanResolve":true,"viewerCanUnresolve":false,"viewerCanReply":true,
"comments":{"nodes":[{"id":"C1","body":"rename this","createdAt":"x","url":"u","diffHunk":"@@ -1 +1 @@\n-a\n+b","author":{"login":"rev"},
"viewerCanUpdate":false,"viewerCanDelete":false,"viewerCanReact":true,
"reactionGroups":[{"content":"THUMBS_UP","viewerHasReacted":true,"reactors":{"totalCount":2}},{"content":"EYES","viewerHasReacted":false,"reactors":{"totalCount":0}}]}]}},
{"id":"T2","isResolved":true,"isOutdated":true,"path":"b.go","line":null,"originalLine":4,"diffSide":"LEFT",
"viewerCanResolve":false,"viewerCanUnresolve":true,"viewerCanReply":true,"comments":{"nodes":[]}}]},
"comments":{"nodes":[{"id":"IC_1","viewerCanUpdate":true,"viewerCanDelete":true,"viewerCanReact":true,"reactionGroups":[]}]}}}}}`

func newFake() *fakeRunner {
	return (&fakeRunner{}).
		on("gh repo view --json nameWithOwner,url", ok(`{"nameWithOwner":"o/r","url":"https://github.com/o/r"}`)).
		on("gh pr view 7 --json", ok(viewJSON)).
		on("gh api graphql -f query=query", ok(extrasJSON)).
		on("gh pr diff 7", ok("diff --git a/a.go b/a.go\n--- a/a.go\n+++ b/a.go\n@@ -1 +1 @@\n-x\n+y\ndiff --git a/b.go b/b.go\n@@ -1 +1 @@\n-p\n+q\n")).
		on("gh pr comment 7", ok("")).
		on("gh run view --job 22 --log-failed", ok("test\tRun go test\t2026-01-01T00:00:00.1Z --- FAIL: TestX\ntest\tRun go test\t2026-01-01T00:00:00.2Z \x1b[31merror: boom\x1b[0m\n"))
}

func TestGetDetailParsesAndCaches(t *testing.T) {
	f := newFake()
	s := New(f.run)
	res := s.GetDetail("/repo", 7, false)
	if !res.OK {
		t.Fatalf("detail failed: %s", res.Error)
	}
	d := res.PR
	if d.State != "open" || d.Checks != "failing" || d.ReviewDecision != "review-required" {
		t.Fatalf("summary wrong: %+v", d.Summary)
	}
	if d.CheckList[0].RunID != "11" || d.CheckList[0].JobID != "22" || d.CheckList[1].JobID != "" {
		t.Fatalf("check ids: %+v", d.CheckList)
	}
	if len(d.Reviews) != 1 || d.Reviews[0].State != "changes-requested" {
		t.Fatalf("reviews: %+v", d.Reviews)
	}
	if strings.Join(d.MergeMethods, ",") != "squash,rebase" || d.DefaultMethod != "squash" || !d.CanMerge || !d.AutoMergeAllowed || !d.CanUpdate {
		t.Fatalf("merge settings: %+v", d)
	}
	if d.MergeBlock != "Checks are failing." {
		t.Fatalf("block = %q", d.MergeBlock)
	}
	if !d.Comments[0].CanEdit || !d.Comments[0].CanDelete || d.Comments[0].Kind != "issue" {
		t.Fatalf("comment extras: %+v", d.Comments[0])
	}
	if len(d.Threads) != 2 {
		t.Fatalf("threads: %+v", d.Threads)
	}
	t1, t2 := d.Threads[0], d.Threads[1]
	if t1.Line != 12 || t1.Side != "right" || !t1.CanResolve || t1.DiffHunk == "" ||
		len(t1.Comments[0].Reactions) != 1 || !t1.Comments[0].Reactions[0].ViewerReacted || t1.Comments[0].Kind != "review-comment" {
		t.Fatalf("thread 1: %+v", t1)
	}
	if t2.Line != 4 || t2.Side != "left" || !t2.CanResolve || !t2.Resolved {
		t.Fatalf("thread 2: %+v", t2)
	}

	s.GetDetail("/repo", 7, false)
	s.ListReviewThreads("/repo", 7)
	if s.HeadCommit("/repo", 7) != d.HeadOid {
		t.Fatal("head not from detail")
	}
	if n := f.count("gh pr view 7"); n != 1 {
		t.Fatalf("pr view calls = %d, want 1 (cached)", n)
	}
	if n := f.count("gh repo view"); n != 1 {
		t.Fatalf("repo view calls = %d, want 1", n)
	}

	if r := s.AddComment("/repo", 7, "hi"); !r.OK {
		t.Fatalf("comment: %s", r.Error)
	}
	s.GetDetail("/repo", 7, false)
	if n := f.count("gh pr view 7"); n != 2 {
		t.Fatalf("a write did not invalidate the detail: %d calls", n)
	}
}

func TestGetDiffReadsPatchOncePerHead(t *testing.T) {
	f := newFake()
	s := New(f.run)
	a := s.GetDiff("/repo", 7, "a.go", "abc1234")
	b := s.GetDiff("/repo", 7, "b.go", "abc1234")
	if !a.OK || !strings.Contains(a.Diff, "+y") || strings.Contains(a.Diff, "b.go") {
		t.Fatalf("a.go diff: %q", a.Diff)
	}
	if !strings.Contains(b.Diff, "+q") || strings.Contains(b.Diff, "a.go") {
		t.Fatalf("b.go diff: %q", b.Diff)
	}
	if n := f.count("gh pr diff"); n != 1 {
		t.Fatalf("pr diff calls = %d, want 1", n)
	}
	s.GetDiff("/repo", 7, "a.go", "def5678")
	if n := f.count("gh pr diff"); n != 2 {
		t.Fatalf("new head should re-read: %d", n)
	}
}

func TestLookupFriendlyReasons(t *testing.T) {
	cases := []struct {
		res       Result
		available bool
		reason    string
	}{
		{Result{Stderr: "no pull requests found for branch \"x\"", Code: 1}, true, ""},
		{Result{Stderr: "gh: executable file not found", Code: codeMissing}, false, msgNoGh},
		{Result{Stderr: "To get started with GitHub CLI, please run:  gh auth login", Code: 4}, false, msgSignedOut},
		{Result{Stderr: "none of the git remotes configured for this repository point to a known GitHub host", Code: 1}, false, msgNoRemote},
	}
	for _, c := range cases {
		l := parseLookup(c.res)
		if l.Available != c.available || l.Reason != c.reason || l.PR != nil {
			t.Errorf("%q => %+v", c.res.Stderr, l)
		}
	}
	l := parseLookup(ok(`{"number":3,"title":"t","url":"u","state":"MERGED","isDraft":false,"headRefName":"h","baseRefName":"b","statusCheckRollup":[]}`))
	if l.PR == nil || l.PR.State != "merged" || l.PR.Checks != "none" {
		t.Fatalf("lookup: %+v", l)
	}
}

func TestBranchPRSharedPerRepoAndBranch(t *testing.T) {
	f := (&fakeRunner{}).
		on("git rev-parse --path-format=absolute --git-common-dir --abbrev-ref HEAD", ok("/repo/.git\nfeat/x\n")).
		on("gh pr view --json", ok(`{"number":9,"title":"t","url":"u","state":"OPEN","isDraft":true,"headRefName":"feat/x","baseRefName":"main","statusCheckRollup":[]}`))
	s := New(f.run)
	a := s.BranchPR("/repo")
	b := s.BranchPR("/repo/wt")
	if a.PR == nil || b.PR == nil || a.PR.Number != 9 || a.PR.State != "draft" {
		t.Fatalf("branch pr: %+v %+v", a, b)
	}
	if n := f.count("gh pr view"); n != 1 {
		t.Fatalf("gh calls = %d, want 1 shared", n)
	}
}

func TestMergeRechecksAndDeletesRemoteBranch(t *testing.T) {
	f := (&fakeRunner{}).
		on("gh pr view 7 --json state", ok(`{"state":"OPEN","isDraft":false,"mergeable":"MERGEABLE","mergeStateStatus":"CLEAN","statusCheckRollup":[],"headRefName":"feat/x","isCrossRepository":false}`)).
		on("gh pr merge 7 --rebase --match-head-commit abcdef1", ok("")).
		on("gh repo view --json nameWithOwner,url", ok(`{"nameWithOwner":"o/r","url":"https://github.com/o/r"}`)).
		on("gh api -X DELETE repos/o/r/git/refs/heads/feat/x", ok(""))
	s := New(f.run)
	r := s.Merge("/repo", 7, MergeOptions{Method: "rebase", HeadOid: "abcdef1", DeleteBranch: true})
	if !r.OK || r.Note != "" {
		t.Fatalf("merge: %+v %v", r, f.calls)
	}
	if f.count("gh api -X DELETE") != 1 {
		t.Fatal("branch not deleted")
	}

	blocked := (&fakeRunner{}).
		on("gh pr view 7 --json state", ok(`{"state":"OPEN","isDraft":false,"mergeable":"CONFLICTING","mergeStateStatus":"DIRTY","statusCheckRollup":[]}`))
	r = New(blocked.run).Merge("/repo", 7, MergeOptions{Method: "squash"})
	if r.OK || !strings.Contains(r.Error, "Conflicts") || blocked.count("gh pr merge") != 0 {
		t.Fatalf("blocked merge went ahead: %+v", r)
	}

	auto := (&fakeRunner{}).on("gh pr merge 7 --squash --auto", ok(""))
	if r := New(auto.run).Merge("/repo", 7, MergeOptions{Method: "squash", Auto: true}); !r.OK {
		t.Fatalf("auto: %+v", r)
	}
}

func TestMergeBlockReasons(t *testing.T) {
	cases := map[string]mergeFacts{
		"Already merged.": {State: "MERGED"},
		"Drafts can’t merge. Mark it ready for review first.": {State: "OPEN", IsDraft: true},
		"Behind the base branch. Update the branch first.":    {State: "OPEN", MergeStateStatus: "BEHIND"},
		"Needs an approving review.":                          {State: "OPEN", MergeStateStatus: "BLOCKED", ReviewDecision: "REVIEW_REQUIRED"},
		"Checks are still running.":                           {State: "OPEN", MergeStateStatus: "UNSTABLE", StatusCheckRollup: []ghCheck{{Status: "IN_PROGRESS"}}},
		"":                                                    {State: "OPEN", MergeStateStatus: "CLEAN"},
	}
	for want, facts := range cases {
		if got := mergeBlock(facts); got != want {
			t.Errorf("%+v => %q, want %q", facts, got, want)
		}
	}
}

func TestCheckLogCleansAndCaches(t *testing.T) {
	f := newFake()
	s := New(f.run)
	l := s.CheckLog("/repo", "22")
	if !l.OK || l.Log != "── Run go test\n--- FAIL: TestX\nerror: boom" {
		t.Fatalf("log = %q", l.Log)
	}
	s.CheckLog("/repo", "22")
	if f.count("gh run view") != 1 {
		t.Fatal("log not cached")
	}
	if r := s.CheckLog("/repo", "abc"); r.OK {
		t.Fatal("non-numeric job id accepted")
	}
}

func TestCreateFillsFromCommits(t *testing.T) {
	title, body, n := fillFromCommits("feat: one\x1fwhy\n\x1e\n", "feat/x")
	if title != "feat: one" || body != "why" || n != 1 {
		t.Fatalf("one: %q %q %d", title, body, n)
	}
	title, body, n = fillFromCommits("feat: one\x1f\x1e\nfix: two\x1fdetail\x1e\n", "feat/x")
	if title != "feat: one" || body != "- feat: one\n- fix: two" || n != 2 {
		t.Fatalf("two: %q %q %d", title, body, n)
	}
	if title, _, _ = fillFromCommits("", "user/add-cool_thing"); title != "Add cool thing" {
		t.Fatalf("branch title: %q", title)
	}
	bases := parseBases("origin/HEAD\norigin/zeta\norigin/main\norigin/feat/x\norigin/alpha\n", "origin", "feat/x", "main")
	if strings.Join(bases, ",") != "main,alpha,zeta" {
		t.Fatalf("bases: %v", bases)
	}
}

func TestCreatePushesWhenNoUpstream(t *testing.T) {
	f := (&fakeRunner{}).
		on("git symbolic-ref --quiet --short HEAD", ok("feat/x\n")).
		on("git rev-parse --abbrev-ref --symbolic-full-name @{upstream}", Result{Code: 128}).
		on("git remote", ok("origin\n")).
		on("git push -u origin HEAD", ok("")).
		on("gh pr create", ok("https://github.com/o/r/pull/8\n"))
	r := New(f.run).Create("/repo", CreateOptions{Title: "T", Body: "B", Base: "main", Draft: true})
	if !r.OK || r.URL != "https://github.com/o/r/pull/8" {
		t.Fatalf("create: %+v", r)
	}
	if f.count("git push -u origin HEAD") != 1 || f.count("gh pr create --title T --body B --head feat/x --base main --draft") != 1 {
		t.Fatalf("calls: %v", f.calls)
	}
}

func TestBehindBase(t *testing.T) {
	const base, head, older = "aaaaaaa1", "bbbbbbb2", "ccccccc3"
	cases := []struct {
		name   string
		answer Result
		want   bool
	}{
		{"the base has moved on", ok(older + "\n"), true},
		{"the branch has the base's tip", ok(base + "\n"), false},
		{"the commits aren't here", Result{Code: 128, Stderr: "fatal: Not a valid commit name"}, false},
	}
	for _, tc := range cases {
		f := (&fakeRunner{}).on("git merge-base "+base+" "+head, tc.answer)
		if got := New(f.run).behindBase("/repo", base, head); got != tc.want {
			t.Errorf("%s: got %v", tc.name, got)
		}
	}
}
