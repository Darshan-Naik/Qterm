package appext

import "testing"

func TestParsePS(t *testing.T) {
	procs := parsePS("  10   1  2.5  1000\n 11 10 0.0 20\nbad line\n")
	if len(procs) != 2 || procs[0].pid != 10 || procs[0].rss != 1000*1024 || procs[1].ppid != 10 {
		t.Fatalf("got %+v", procs)
	}
}

func TestGroupUsage(t *testing.T) {
	procs := []usageProc{
		{pid: 100, ppid: 1, cpu: 10, rss: 100},   // the app
		{pid: 200, ppid: 100, cpu: 40, rss: 200}, // pty shell for s1
		{pid: 201, ppid: 200, cpu: 40, rss: 300}, // agent under it
		{pid: 300, ppid: 100, cpu: 20, rss: 50},  // chat agent (env says s2)
		{pid: 400, ppid: 100, cpu: 2, rss: 10},   // helper nobody owns
		{pid: 999, ppid: 1, cpu: 99, rss: 999},   // unrelated process
	}
	owned := map[int]usageOwner{
		200: {kind: "terminal", id: "s1"},
		300: {kind: "session", id: "s2"},
	}
	groups := groupUsage(procs, 100, owned, 2)
	byID := map[string]SystemUsageGroup{}
	for _, g := range groups {
		byID[g.ID] = g
	}
	if g := byID["s1"]; g.Processes != 2 || g.MemoryBytes != 500 || g.CPUPercent != 40 {
		t.Fatalf("s1 %+v", g)
	}
	if g := byID["s2"]; g.Kind != "session" || g.CPUPercent != 10 {
		t.Fatalf("s2 %+v", g)
	}
	if g := byID["app"]; g.Processes != 1 || g.MemoryBytes != 100 {
		t.Fatalf("app %+v", g)
	}
	if g := byID["other"]; g.Processes != 1 {
		t.Fatalf("other %+v", g)
	}
	if _, ok := byID["999"]; ok || len(groups) != 4 {
		t.Fatalf("unexpected groups %+v", groups)
	}
	if groups[0].ID != "s1" {
		t.Fatalf("not sorted by cpu: %+v", groups)
	}
}
