package main

import (
	"testing"

	"qterm/internal/config"
)

func TestReorderSessionsPlacesOnlyThatProject(t *testing.T) {
	a := testLifecycleApp(t)
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Sessions = []config.SessionMeta{
			{ID: "a", ProjectID: "p"},
			{ID: "b", ProjectID: "p"},
			{ID: "c", ProjectID: "p", SortOrder: 1},
			{ID: "x", ProjectID: "q", SortOrder: 5},
		}
	})
	if err := a.ReorderSessions("p", []string{"b", "a", "x"}); err != nil {
		t.Fatal(err)
	}
	got := map[string]int{}
	for _, s := range a.store.Get().Sessions {
		got[s.ID] = s.SortOrder
	}
	if got["b"] != 1 || got["a"] != 2 || got["c"] != 4 || got["x"] != 5 {
		t.Fatalf("orders = %v", got)
	}
}
