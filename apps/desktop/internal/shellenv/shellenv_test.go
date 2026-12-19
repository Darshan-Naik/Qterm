package shellenv

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestParseReadsBetweenMarks(t *testing.T) {
	out := []byte("motd noise\n" + mark + "PATH=/a:/b\x00HOME=/h\x00_=/bin/env\x00TERM=dumb\x00PWD=/elsewhere\x00" + mark + "trailing")
	env := parse(out, "/proj")
	got := strings.Join(env, "|")
	if got != "PATH=/a:/b|HOME=/h|PWD=/proj" {
		t.Fatalf("parse = %q", got)
	}
	if parse([]byte("no marks"), "/x") != nil {
		t.Fatal("expected nil without marks")
	}
	if parse([]byte(mark+"HOME=/h\x00"+mark), "/x") != nil {
		t.Fatal("expected nil without PATH")
	}
}

func TestOverlayMergesPath(t *testing.T) {
	env := overlay([]string{"PATH=/usr/bin:/bin", "A=1"}, []string{"PATH=/mise/bin:/usr/bin", "A=2", "B=3"})
	got := map[string]string{}
	for _, kv := range env {
		k, v, _ := strings.Cut(kv, "=")
		got[k] = v
	}
	if got["PATH"] != "/mise/bin:/usr/bin:/bin" || got["A"] != "2" || got["B"] != "3" {
		t.Fatalf("overlay = %v", got)
	}
	if len(overlay([]string{"A=1"}, nil)) != 1 {
		t.Fatal("nil capture should return base")
	}
}

func TestLookPathUsesFolderPath(t *testing.T) {
	bin := t.TempDir()
	tool := filepath.Join(bin, "qterm-fake-tool")
	if err := os.WriteFile(tool, []byte("#!/bin/sh\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	proj := t.TempDir()
	prev := shared
	shared = &cache{
		entries:  map[string]*entry{},
		inflight: map[string]chan struct{}{},
		ticker:   true,
		capture: func(dir string) []string {
			return []string{"PATH=" + bin}
		},
	}
	defer func() { shared = prev }()
	if got := LookPath("qterm-fake-tool", proj); got != tool {
		t.Fatalf("LookPath = %q, want %q", got, tool)
	}
	if got := LookPath("qterm-definitely-missing", proj); got != "" {
		t.Fatalf("missing tool resolved to %q", got)
	}
}
