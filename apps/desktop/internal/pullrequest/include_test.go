package pullrequest

import "testing"

func TestWithOpenAddsOldOnesStillOpen(t *testing.T) {
	f := (&fakeRunner{}).
		on("gh pr view 3", ok(`{"number":3,"title":"Old","state":"OPEN"}`)).
		on("gh pr view 4", ok(`{"number":4,"title":"Merged","state":"MERGED"}`))
	s := New(f.run)
	l := List{Available: true, PRs: []ListItem{{Summary: Summary{Number: 9}}}}
	for range 2 {
		got := s.WithOpen("/repo", l, []int{9, 3, 4, 3, 5})
		if len(got.PRs) != 2 || got.PRs[1].Number != 3 || len(l.PRs) != 1 {
			t.Fatalf("got %+v", got.PRs)
		}
	}
	if n := f.count("gh pr view 3"); n != 1 {
		t.Fatalf("looked #3 up %d times", n)
	}
}
