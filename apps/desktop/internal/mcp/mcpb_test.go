package mcp

import (
	"archive/zip"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestInstallExtensionResolvesPlaceholders(t *testing.T) {
	tmp := t.TempDir()
	archive := filepath.Join(tmp, "demo.mcpb")
	mustWriteZip(t, archive, map[string]string{
		"manifest.json": `{
  "name": "demo server",
  "display_name": "Demo",
  "description": "test ext",
  "version": "0.1.0",
  "server": {
    "mcp_config": {
      "command": "${__dirname}/bin/run",
      "args": ["--home", "${HOME}", "--key", "${user_config.api_key}"],
      "env": {"TOKEN": "${user_config.token}"}
    }
  },
  "user_config": {
    "api_key": {"title": "API Key", "required": true},
    "token": {"default": "preset"}
  }
}`,
		"bin/run": "#!/bin/sh\n",
	})

	dataDir := filepath.Join(tmp, "data")
	draft, err := InstallExtension(archive, dataDir)
	if err != nil {
		t.Fatal(err)
	}
	if draft.Name != "demo-server" {
		t.Fatalf("name=%q", draft.Name)
	}
	if draft.Title != "Demo" {
		t.Fatalf("title=%q", draft.Title)
	}
	if !strings.HasPrefix(draft.Config.Command, draft.Location) {
		t.Fatalf("command should be under location: %q loc=%q", draft.Config.Command, draft.Location)
	}
	if draft.Config.Env["TOKEN"] != "preset" {
		t.Fatalf("env token=%q", draft.Config.Env["TOKEN"])
	}
	if len(draft.Required) != 1 || draft.Required[0] != "API Key" {
		t.Fatalf("required=%v", draft.Required)
	}
	if _, err := os.Stat(filepath.Join(draft.Location, "manifest.json")); err != nil {
		t.Fatal(err)
	}
}

func TestInstallExtensionRejectsTraversal(t *testing.T) {
	tmp := t.TempDir()
	archive := filepath.Join(tmp, "bad.mcpb")
	mustWriteZip(t, archive, map[string]string{
		"../evil.txt":   "nope",
		"manifest.json": `{"name":"x","server":{"mcp_config":{"command":"true"}}}`,
	})
	_, err := InstallExtension(archive, filepath.Join(tmp, "data"))
	if err == nil {
		t.Fatal("expected traversal error")
	}
}

func mustWriteZip(t *testing.T, path string, files map[string]string) {
	t.Helper()
	f, err := os.Create(path)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	zw := zip.NewWriter(f)
	for name, body := range files {
		w, err := zw.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := w.Write([]byte(body)); err != nil {
			t.Fatal(err)
		}
	}
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
}
