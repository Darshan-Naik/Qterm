package pi

import (
	"os"
	"path/filepath"
	"testing"
)

func TestLoadChatHistoryRebuildsTurns(t *testing.T) {
	path := filepath.Join(t.TempDir(), "session.jsonl")
	lines := `{"type":"session","id":"s1"}
{"type":"message","message":{"role":"user","content":"list files"}}
{"type":"message","message":{"role":"assistant","content":[{"type":"thinking","thinking":"look"},{"type":"text","text":"Sure."},{"type":"toolCall","id":"t1","name":"bash","arguments":{"command":"ls"}}]}}
{"type":"message","message":{"role":"toolResult","toolCallId":"t1","content":[{"type":"text","text":"a.go"}],"isError":false}}
`
	if err := os.WriteFile(path, []byte(lines), 0o644); err != nil {
		t.Fatal(err)
	}
	items, err := provider{}.LoadChatHistory("", path)
	if err != nil {
		t.Fatal(err)
	}
	kinds := []string{}
	for _, it := range items {
		kinds = append(kinds, it.Kind)
	}
	want := []string{"user", "thinking", "assistant", "tool"}
	if len(kinds) != len(want) {
		t.Fatalf("kinds = %v, want %v", kinds, want)
	}
	for i := range want {
		if kinds[i] != want[i] {
			t.Fatalf("kinds = %v, want %v", kinds, want)
		}
	}
	tool := items[3]
	if tool.Name != "Bash" || tool.Summary != "ls" || tool.Result != "a.go" || tool.Status != "done" {
		t.Fatalf("tool = %+v", tool)
	}
}
