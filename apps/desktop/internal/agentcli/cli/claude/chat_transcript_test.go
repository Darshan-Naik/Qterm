package claude

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"qterm/internal/agentcli/core"
)

func said(kind, id, parent, text string) string {
	return fmt.Sprintf(`{"type":%q,"uuid":%q,"parentUuid":%q,"sessionId":"s","message":{"role":%q,"content":%q}}`, kind, id, parent, kind, text)
}

func boundary(id, logical, trigger, extra string) string {
	return fmt.Sprintf(`{"type":"system","subtype":"compact_boundary","uuid":%q,"parentUuid":null,"logicalParentUuid":%q,"compactMetadata":{"trigger":%q,"preTokens":90000,"postTokens":4000%s}}`, id, logical, trigger, extra)
}

func summary(id, parent string) string {
	return fmt.Sprintf(`{"type":"user","uuid":%q,"parentUuid":%q,"isCompactSummary":true,"message":{"role":"user","content":"This session is being continued from a previous conversation that ran out of context."}}`, id, parent)
}

func writeTranscript(t *testing.T, lines ...string) string {
	t.Helper()
	home := t.TempDir()
	t.Setenv("HOME", home)
	path := filepath.Join(home, ".claude", "projects", "-w", "s.jsonl")
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(strings.Join(lines, "\n")+"\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	return path
}

func shownHistory(t *testing.T, id string) string {
	t.Helper()
	items, err := chatProvider{}.LoadChatHistory("/w", id)
	if err != nil {
		t.Fatal(err)
	}
	out := make([]string, len(items))
	for i, it := range items {
		out[i] = it.Text
		if it.Earlier {
			out[i] = "~" + out[i]
		}
	}
	return strings.Join(out, "|")
}

const divider = "Earlier conversation summarised · 90,000 → 4,000 tokens"

func TestHistoryGoesPastSummaries(t *testing.T) {
	cases := []struct {
		name  string
		lines []string
		want  string
	}{
		{"never summarised", []string{said("user", "u1", "", "one"), said("assistant", "a1", "u1", "two")}, "one|two"},
		{"summarised once", []string{
			said("user", "u1", "", "one"), said("assistant", "a1", "u1", "two"),
			boundary("b1", "a1", "auto", ""), summary("m1", "b1"),
			said("user", "u2", "m1", "three"),
		}, "~one|two|" + divider + "|three"},
		{"summarised twice, with an abandoned branch", []string{
			said("user", "u1", "", "one"), said("user", "x", "u1", "abandoned"), said("assistant", "a1", "u1", "two"),
			boundary("b1", "a1", "auto", ""), summary("m1", "b1"), said("user", "u2", "m1", "three"),
			boundary("b2", "u2", "manual", ""), summary("m2", "b2"), said("user", "u3", "m2", "four"),
		}, "~one|two|" + divider + "|~three|" + divider + "|four"},
		{"messages kept through the summary", []string{
			said("user", "u1", "", "one"), said("assistant", "a1", "u1", "two"), said("user", "u2", "a1", "kept"),
			boundary("b1", "u2", "auto", `,"preservedMessages":{"anchorUuid":"m1","uuids":["u2"]}`), summary("m1", "b1"),
			said("assistant", "a2", "u2", "three"),
		}, "~one|two|kept|" + divider + "|three"},
		{"the older note of what was kept", []string{
			said("user", "u1", "", "one"), said("user", "u2", "u1", "kept"), said("assistant", "a2", "u2", "also kept"),
			boundary("b1", "a2", "auto", `,"preservedSegment":{"headUuid":"u2","anchorUuid":"m1","tailUuid":"a2"}`), summary("m1", "b1"),
			said("user", "u3", "m1", "three"),
		}, "~one|kept|also kept|" + divider + "|three"},
		{"let go of on purpose", []string{
			said("user", "u1", "", "one"), boundary("b1", "u1", "rewind", ""), said("user", "u2", "b1", "two"),
		}, "two"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			writeTranscript(t, c.lines...)
			if got := shownHistory(t, "s"); got != c.want {
				t.Fatalf("got  %s\nwant %s", got, c.want)
			}
		})
	}
}

func TestForkAfterASummaryKeepsWhatCameBefore(t *testing.T) {
	writeTranscript(t,
		said("user", "u1", "", "one"), said("user", "u2", "u1", "kept"),
		boundary("b1", "u2", "auto", `,"preservedMessages":{"anchorUuid":"m1","uuids":["u2"]}`), summary("m1", "b1"),
		said("assistant", "a1", "u2", "two"), said("user", "u3", "a1", "three"),
	)
	id, err := chatProvider{}.ForkChat(core.ChatForkOptions{Cwd: "/w", ResumeID: "s", BeforeUUID: "u3"})
	if err != nil || id == "" {
		t.Fatalf("fork: %q %v", id, err)
	}
	if got, want := shownHistory(t, id), "~one|kept|"+divider+"|two"; got != want {
		t.Fatalf("got  %s\nwant %s", got, want)
	}
}
