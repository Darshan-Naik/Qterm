package git

import (
	"slices"
	"testing"
)

func TestOwnWorktrees(t *testing.T) {
	trees := []Worktree{
		{Path: "/repo", Main: true},
		{Path: "/repo/.worktree/feat"},
		{Path: "/elsewhere/by-hand"},
		{Path: "/elsewhere/in-use"},
		{Path: "/elsewhere/in-use-not"},
	}
	var got []string
	for _, w := range OwnWorktrees(trees, []string{"/repo", "/elsewhere/in-use/apps/web"}) {
		got = append(got, w.Path)
	}
	if want := []string{"/repo", "/repo/.worktree/feat", "/elsewhere/in-use"}; !slices.Equal(got, want) {
		t.Fatalf("got %v, want %v", got, want)
	}
}
