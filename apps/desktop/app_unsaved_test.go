package main

import (
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"qterm/internal/config"
	"qterm/internal/fsx"
)

// pageWith stands in for the windows' pages: failing keys stay unsaved.
func pageWith(a *App, autoSave bool, failing ...string) *[]string {
	said := &[]string{}
	a.unsaved.tell = func(order unsavedOrder) {
		*said = append(*said, order.Action)
		var left []string
		for _, key := range order.Keys {
			if slices.Contains(failing, key) && order.Action != unsavedDiscard || order.Action == unsavedAuto && !autoSave {
				left = append(left, key)
			}
		}
		a.UnsavedApplied(order.ID, left)
	}
	return said
}

func TestSettleUnsaved(t *testing.T) {
	files := []UnsavedFile{{Key: "/p/a.ts", Path: "a.ts"}, {Key: "/p/b.ts", Path: "b.ts"}}
	for _, c := range []struct {
		name     string
		autoSave bool
		failing  []string
		answer   string
		asked    int // files asked about
		want     bool
	}{
		{"auto save needs no question", true, nil, unsavedCancel, 0, true},
		{"asks only about what auto save could not write", true, []string{"/p/b.ts"}, unsavedDiscard, 1, true},
		{"asks once for all when it is off", false, nil, unsavedSave, 2, true},
		{"stays when the user cancels", false, nil, unsavedCancel, 2, false},
		{"stays when a save fails", false, []string{"/p/a.ts"}, unsavedSave, 2, false},
	} {
		t.Run(c.name, func(t *testing.T) {
			a := &App{}
			a.SetUnsavedWork("main", true, files)
			pageWith(a, c.autoSave, c.failing...)
			asked := 0
			a.unsaved.ask = func(files []UnsavedFile) string { asked = len(files); return c.answer }
			if got := a.settleUnsaved(); got != c.want || asked != c.asked {
				t.Fatalf("settled %v after asking about %d", got, asked)
			}
		})
	}
}

func TestUnsavedDraftsAreNotAskedAbout(t *testing.T) {
	a := &App{}
	a.SetUnsavedWork("main", true, nil)
	if !a.unsaved.any() || a.hasUnsavedFiles() || !a.settleUnsaved() {
		t.Fatal("a draft holds off an unasked restart, not a quit")
	}
}

func TestAPageThatStoppedWorkingCannotHoldUpAYes(t *testing.T) {
	was := unsavedAnswerWait
	unsavedAnswerWait = 5 * time.Millisecond
	t.Cleanup(func() { unsavedAnswerWait = was })
	a := &App{}
	a.SetUnsavedWork("main", true, []UnsavedFile{{Key: "/p/a.ts", Path: "a.ts"}})
	a.unsaved.tell = func(unsavedOrder) {}
	if left := a.ApplyUnsaved([]string{"/p/a.ts"}, unsavedSave); len(left) != 1 {
		t.Fatalf("a save nobody confirmed: %v", left)
	}
	if left := a.ApplyUnsaved([]string{"/p/a.ts"}, unsavedDiscard); len(left) != 0 || a.hasUnsavedFiles() {
		t.Fatalf("still held: %v", left)
	}
}

func TestUnsavedInTheWay(t *testing.T) {
	a := &App{}
	a.SetUnsavedWork("main", true, []UnsavedFile{{Key: "/p/a.ts", Path: "a.ts"}, {Key: "/p2/c.ts", Path: "c.ts"}})
	pageWith(a, false)
	if said := a.unsavedInTheWay("/p"); !strings.Contains(said, "a.ts") || strings.Contains(said, "c.ts") {
		t.Fatalf("said %q", said)
	}
	pageWith(a, true)
	if said := a.unsavedInTheWay("/p"); said != "" {
		t.Fatalf("auto save wrote it, yet %q", said)
	}
}

func TestQuitAsksAboutUnsavedFiles(t *testing.T) {
	a := &App{}
	a.SetUnsavedWork("main", true, []UnsavedFile{{Key: "/p/a.ts", Path: "a.ts"}})
	pageWith(a, false)
	asked := make(chan bool, 1)
	a.unsaved.ask = func([]UnsavedFile) string { asked <- true; return unsavedCancel }
	if a.shouldQuit() {
		t.Fatal("quit over unsaved text")
	}
	select {
	case <-asked:
	case <-time.After(2 * time.Second):
		t.Fatal("never asked")
	}
}

func TestInstructionsChangedMeanwhileAreNotWrittenOver(t *testing.T) {
	store := config.NewTestStore(filepath.Join(t.TempDir(), "config.json"))
	defer store.Close()
	a := &App{store: store}
	if res := a.SaveInstruction("", " Be brief. ", ""); !res.OK || res.Version != "Be brief." {
		t.Fatalf("%+v", res)
	}
	if res := a.SaveInstruction("claude", "Prefer Go.", ""); !res.OK {
		t.Fatalf("%+v", res)
	}
	// One box never touches the other's text.
	if got := a.GetAgentInstructions(); got.Shared != "Be brief." || got.ByAgent["claude"] != "Prefer Go." {
		t.Fatalf("saved %+v", got)
	}
	if res := a.SaveInstruction("", "Mine", "older"); res.OK || res.Reason != fsx.ReasonChanged {
		t.Fatalf("%+v", res)
	}
	if got := a.GetAgentInstructions().Shared; got != "Be brief." {
		t.Fatalf("written over: %q", got)
	}
	if res := a.SaveInstruction("claude", " ", "Prefer Go."); !res.OK {
		t.Fatalf("%+v", res)
	}
	if got := a.GetAgentInstructions(); len(got.ByAgent) != 0 {
		t.Fatalf("a cleared box is kept: %+v", got)
	}
}

func TestASoulChangedMeanwhileIsNotWrittenOver(t *testing.T) {
	store := config.NewTestStore(filepath.Join(t.TempDir(), "config.json"))
	defer store.Close()
	_ = store.Update(func(cfg *config.AppConfig) { cfg.Bots = []config.BotMeta{{ID: "b", Name: "Scout", Soul: "theirs"}} })
	a := &App{store: store}
	if res := a.SaveBotSoul("b", "mine", "one"); res.OK || res.Reason != fsx.ReasonChanged {
		t.Fatalf("%+v", res)
	}
	if res := a.SaveBotSoul("b", " mine ", "theirs"); !res.OK || res.Version != "mine" {
		t.Fatalf("%+v", res)
	}
	if bot, _ := a.botByID("b"); bot.Soul != "mine" {
		t.Fatalf("saved %q", bot.Soul)
	}
}
