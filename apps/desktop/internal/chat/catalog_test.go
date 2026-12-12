package chat

import "testing"

func TestCatalogRemembersAndReloads(t *testing.T) {
	dir := t.TempDir()
	cat := NewCatalog(dir)

	// Falls back to curated defaults before live discovery.
	claudeDefaults := cat.KnownModels("claude")
	if len(claudeDefaults) == 0 {
		t.Fatal("expected default models for claude")
	}

	// Live ACP models override & persist across restarts.
	live := []ModelInfo{
		{
			ID:          "gemini-3-pro",
			Label:       "Gemini 3 Pro",
			Description: "Live model from ACP",
			Efforts:     []string{"low", "medium", "high"},
		},
	}
	cat.RememberModels("agy", live)
	cat.RememberCommands("agy", "/tmp/work", []CommandInfo{
		{Name: "review", Description: "Review current changes"},
	})
	cat.Flush()

	reloaded := NewCatalog(dir)
	got := reloaded.KnownModels("agy")
	if len(got) != 1 || got[0].ID != "gemini-3-pro" || len(got[0].Efforts) != 3 {
		t.Fatalf("unexpected reloaded models: %+v", got)
	}
	cmds := reloaded.KnownCommands("agy", "/tmp/work")
	if len(cmds) != 1 || cmds[0].Name != "review" {
		t.Fatalf("unexpected reloaded commands: %+v", cmds)
	}
}
