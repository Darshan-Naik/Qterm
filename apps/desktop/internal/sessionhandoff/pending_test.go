package sessionhandoff

import "testing"

func TestPendingSurvivesARestart(t *testing.T) {
	dir := t.TempDir()
	s := NewPendingStore(dir)
	if _, ok := s.Get("a"); ok {
		t.Fatal("nothing is waiting yet")
	}
	if err := s.Set("a", Pending{FromAgent: "One", Brief: "b"}); err != nil {
		t.Fatal(err)
	}
	again := NewPendingStore(dir)
	if p, ok := again.Get("a"); !ok || p.FromAgent != "One" || p.Brief != "b" {
		t.Fatalf("after a restart: %+v %v", p, ok)
	}
	again.Clear("a")
	if _, ok := NewPendingStore(dir).Get("a"); ok {
		t.Fatal("cleared for good")
	}
}
