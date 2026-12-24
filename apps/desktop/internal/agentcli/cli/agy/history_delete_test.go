package agy

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func putFile(t *testing.T, path, body string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := writeFile(path, body); err != nil {
		t.Fatal(err)
	}
}

func deleteHome(t *testing.T, clean func(bin, id string) error) {
	t.Helper()
	t.Setenv("HOME", t.TempDir())
	t.Setenv("PATH", t.TempDir())
	was := runAgyClean
	runAgyClean = clean
	t.Cleanup(func() { runAgyClean = was })
	putFile(t, agyTranscriptPath("one"), "{}\n")
	putFile(t, agyTranscriptPath("two"), "{}\n")
	putFile(t, agyHistoryPath(), `{"conversationId":"one"}`+"\n"+`{"conversationId":"two"}`+"\n")
}

func TestDeleteUsesTheInstallersCopyOffPath(t *testing.T) {
	var ran string
	deleteHome(t, func(bin, id string) error { ran = bin + " " + id; return nil })
	putFile(t, agyInstallPath(), "#!/bin/sh\n")
	ok, err := (adapter{}).DeleteSession("one")
	if err != nil || !ok || ran != agyInstallPath()+" one" {
		t.Fatalf("ok=%v err=%v ran=%q", ok, err, ran)
	}
}

func TestDeleteByHandWhenTheCLICannot(t *testing.T) {
	deleteHome(t, func(string, string) error { return errors.New("no") })
	ok, err := (adapter{}).DeleteSession("one")
	if err != nil || !ok {
		t.Fatalf("ok=%v err=%v", ok, err)
	}
	if (adapter{}).TranscriptPath("", "one") != "" || (adapter{}).TranscriptPath("", "two") == "" {
		t.Fatal("wrong conversation removed")
	}
	left, _ := os.ReadFile(agyHistoryPath())
	if strings.Contains(string(left), "one") || !strings.Contains(string(left), "two") {
		t.Fatalf("prompt log: %s", left)
	}
}

func TestDeleteRefusesAPathForAnID(t *testing.T) {
	deleteHome(t, func(string, string) error { t.Fatal("ran"); return nil })
	for _, id := range []string{"", "../two", "a/b", "--all"} {
		if ok, err := (adapter{}).DeleteSession(id); ok || err == nil {
			t.Fatalf("%q was accepted", id)
		}
	}
}
