package pullrequest

import "testing"

func TestForCommitPrefersMergedAndCaches(t *testing.T) {
	f := (&fakeRunner{}).
		on("gh repo view", ok(`{"nameWithOwner":"acme/app","url":"https://github.com/acme/app"}`)).
		on("gh api repos/acme/app/commits/abc1234/pulls", ok(`[
			{"number":7,"title":"Draft","html_url":"u7","state":"open","draft":true},
			{"number":9,"title":"Fix","html_url":"u9","state":"closed","merged_at":"2026-01-01T00:00:00Z","head":{"ref":"fix"},"base":{"ref":"main"}}
		]`))
	s := New(f.run)
	l := s.ForCommit("/repo", "abc1234")
	if !l.Available || l.PR == nil || l.PR.Number != 9 || l.PR.State != "merged" || l.PR.BaseRefName != "main" {
		t.Fatalf("got %+v %+v", l, l.PR)
	}
	s.ForCommit("/repo", "abc1234")
	if n := f.count("gh api repos/acme/app/commits/abc1234/pulls"); n != 1 {
		t.Fatalf("asked GitHub %d times", n)
	}
	if l := s.ForCommit("/repo", "not a sha"); l.Available {
		t.Fatalf("bad sha: %+v", l)
	}
}

func TestForCommitWithoutPullRequest(t *testing.T) {
	f := (&fakeRunner{}).
		on("gh repo view", ok(`{"nameWithOwner":"acme/app","url":"https://github.com/acme/app"}`)).
		on("gh api", ok(`[]`))
	l := New(f.run).ForCommit("/repo", "abc1234")
	if !l.Available || l.PR != nil {
		t.Fatalf("got %+v", l)
	}
}
