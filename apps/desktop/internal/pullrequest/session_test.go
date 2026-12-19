package pullrequest

import (
	"reflect"
	"testing"
)

func TestOtherNumbers(t *testing.T) {
	raised := []string{
		"https://github.com/Acme/App/pull/3",
		"https://github.com/acme/app/pull/12",
		"https://github.com/acme/app/pull/12/files",
		"https://github.com/acme/app/pull/7",
		"https://github.com/other/repo/pull/99",
		"not a url",
	}
	if got := otherNumbers(raised, "acme/app", 7); !reflect.DeepEqual(got, []int{12, 3}) {
		t.Fatalf("got %v", got)
	}
}

func TestSessionPRs(t *testing.T) {
	f := (&fakeRunner{}).
		on("git rev-parse", ok("/repo/.git\nfeature\n")).
		on("gh pr view", ok(`{"number":7,"title":"Feature","url":"https://github.com/acme/app/pull/7","state":"OPEN","headRefName":"feature","baseRefName":"main","statusCheckRollup":[]}`)).
		on("gh repo view", ok(`{"nameWithOwner":"acme/app","url":"https://github.com/acme/app"}`)).
		on("gh api graphql", ok(`{"data":{"repository":{
			"p12":{"number":12,"title":"Twelve","url":"https://github.com/acme/app/pull/12","state":"MERGED","commits":{"nodes":[{"commit":{"statusCheckRollup":{"state":"FAILURE"}}}]}},
			"p3":null}}}`))
	s := New(f.run)
	got := s.SessionPRs("/repo", []string{
		"https://github.com/acme/app/pull/7",
		"https://github.com/acme/app/pull/12",
		"https://github.com/acme/app/pull/3",
	})
	if !got.Available || got.Branch == nil || got.Branch.Number != 7 || !got.BranchRaised {
		t.Fatalf("branch: %+v", got)
	}
	if len(got.Others) != 2 || got.Others[0].Number != 12 || got.Others[0].State != "merged" || got.Others[0].Checks != "failing" {
		t.Fatalf("others: %+v", got.Others)
	}
	if got.Others[1].Number != 3 || got.Others[1].Title != "" {
		t.Fatalf("missing PR kept as a placeholder: %+v", got.Others[1])
	}
	s.SessionPRs("/repo", []string{"https://github.com/acme/app/pull/12", "https://github.com/acme/app/pull/3"})
	if n := f.count("gh api graphql"); n != 1 {
		t.Fatalf("graphql calls: %d", n)
	}
}

func TestSessionPRsWithoutRaised(t *testing.T) {
	f := (&fakeRunner{}).
		on("git rev-parse", ok("/repo/.git\nfeature\n")).
		on("gh pr view", ok(`{"number":7,"title":"Feature","url":"https://github.com/acme/app/pull/7","state":"CLOSED"}`))
	got := New(f.run).SessionPRs("/repo", nil)
	if !got.Available || got.Branch != nil || len(got.Others) != 0 {
		t.Fatalf("got %+v", got)
	}
}
