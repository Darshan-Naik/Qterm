package agentcli

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"

	"qterm/internal/agentcli/core"
)

// fakeCLI puts a command on PATH that prints its arguments, one per line.
func fakeCLI(t *testing.T, names ...string) {
	t.Helper()
	dir := t.TempDir()
	for _, name := range names {
		script := "#!/bin/sh\nfor a in \"$@\"; do printf '<%s>\\n' \"$a\"; done\n"
		if err := os.WriteFile(filepath.Join(dir, name), []byte(script), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	t.Setenv("PATH", dir+":/usr/bin:/bin")
	t.Setenv("HOME", t.TempDir())
}

func runTyped(t *testing.T, cmd string) string {
	t.Helper()
	out, err := exec.Command("/bin/sh", "-c", cmd).CombinedOutput()
	if err != nil {
		t.Fatalf("%s: %v\n%s", cmd, err, out)
	}
	return string(out)
}

const awkwardInstructions = "Keep it \"short\".\nDon't push; $HOME `date` <b>"

func TestLaunchCommandCarriesInstructions(t *testing.T) {
	fakeCLI(t, "claude", "codex", "pi")
	data := filepath.Join(t.TempDir(), "with space")
	opts := core.LaunchOptions{Instructions: awkwardInstructions, DataDir: data, ExtraArgs: "--model x"}
	for id, want := range map[string]string{
		"claude": "<--append-system-prompt>\n<" + awkwardInstructions + ">\n<--model>\n<x>\n",
		"codex":  `<developer_instructions="Keep it \"short\".\nDon't push; $HOME ` + "`date`" + ` \u003cb\u003e">` + "\n<--model>\n<x>\n",
		"pi":     "<--append-system-prompt>\n<" + awkwardInstructions + ">\n<--model>\n<x>\n",
	} {
		cmd, err := LaunchCommand(id, opts)
		if err != nil {
			t.Fatal(err)
		}
		if strings.Contains(cmd, "short") {
			t.Errorf("%s: the text itself is on the typed line: %s", id, cmd)
		}
		if got := runTyped(t, cmd); !strings.HasSuffix(got, want) {
			t.Errorf("%s got:\n%s\nwant suffix:\n%s", id, got, want)
		}
	}
}

func TestResumeCommandCarriesInstructions(t *testing.T) {
	fakeCLI(t, "claude", "codex")
	for _, id := range []string{"claude", "codex"} {
		opts := core.LaunchOptions{ResumeID: "abc-1", Instructions: "Be brief.", DataDir: t.TempDir()}
		launched, err := LaunchCommand(id, opts)
		if err != nil {
			t.Fatal(err)
		}
		resumed, err := ResumeCommand(id, opts)
		if err != nil || resumed != launched {
			t.Errorf("%s: resume %q (%v), launch %q", id, resumed, err, launched)
		}
		if got := runTyped(t, resumed); !strings.Contains(got, "<abc-1>") || !strings.Contains(got, "Be brief.") {
			t.Errorf("%s: %s", id, got)
		}
	}
}

func TestLaunchCommandWithoutInstructions(t *testing.T) {
	fakeCLI(t, "claude", "gemini")
	data := t.TempDir()
	plain, _ := LaunchCommand("claude", core.LaunchOptions{DataDir: data})
	if strings.Contains(plain, "append-system-prompt") {
		t.Errorf("nothing written, but got %s", plain)
	}
	// An agent with no way to take them starts as it always did.
	with, _ := LaunchCommand("gemini", core.LaunchOptions{DataDir: data, Instructions: "x"})
	without, _ := LaunchCommand("gemini", core.LaunchOptions{})
	if with != without {
		t.Errorf("gemini launch changed: %s", with)
	}
	if _, err := os.Stat(filepath.Join(data, "agent", "instructions")); err == nil {
		t.Error("a file was left for an agent that can't read it")
	}
}

func TestAConnectedAgentsCommandBringsThePlugin(t *testing.T) {
	fakeCLI(t, "claude")
	data := t.TempDir()
	before, err := LaunchCommand("claude", core.LaunchOptions{DataDir: data})
	if err != nil || strings.Contains(before, "plugin-dir") {
		t.Fatalf("not connected: %q (%v)", before, err)
	}
	if _, err := Install("claude", data, "/x/q-term"); err != nil {
		t.Fatal(err)
	}
	want := "<--plugin-dir=" + core.SessionPluginRoot("claude") + ">"
	for _, opts := range []core.LaunchOptions{{DataDir: data}, {DataDir: data, ResumeID: "abc-1"}} {
		cmd, err := LaunchCommand("claude", opts)
		if err != nil {
			t.Fatal(err)
		}
		if got := runTyped(t, cmd); !strings.Contains(got, want) {
			t.Errorf("%s\ngot:\n%s\nwant %s", cmd, got, want)
		}
	}
}
