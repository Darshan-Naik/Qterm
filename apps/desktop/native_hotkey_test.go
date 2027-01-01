//go:build !engine

package main

import (
	"errors"
	"path/filepath"
	"testing"

	"qterm/internal/config"
	"qterm/internal/globhotkey"
)

// stubHotkeys records what is registered; keys in held belong to another app.
func stubHotkeys(t *testing.T, held ...string) map[string]string {
	t.Helper()
	got := map[string]string{}
	register, unregister := registerHotkey, unregisterHotkey
	registerHotkey = func(id string, c config.KeyChord, _ globhotkey.Handler) error {
		delete(got, id)
		for _, key := range held {
			if c.Key == key {
				return errors.New("held")
			}
		}
		if !c.Alt && !c.MetaOrCtrl && !c.CtrlOnly {
			return globhotkey.ErrUnsupported
		}
		got[id] = c.Key
		return nil
	}
	unregisterHotkey = func(id string) { delete(got, id) }
	t.Cleanup(func() { registerHotkey, unregisterHotkey = register, unregister })
	return got
}

func hotkeyByID(t *testing.T, list []SystemHotkey, id string) SystemHotkey {
	t.Helper()
	for _, h := range list {
		if h.ID == id {
			return h
		}
	}
	t.Fatalf("no shortcut %q", id)
	return SystemHotkey{}
}

func TestSystemHotkeys(t *testing.T) {
	registered := stubHotkeys(t, "k", "b")
	a := &App{store: config.NewTestStore(filepath.Join(t.TempDir(), "config.json"))}
	a.initSystemHotkeys()

	if registered[globhotkey.IDVisor] != "`" || registered[globhotkey.IDQuickEntry] != " " {
		t.Fatalf("defaults not registered: %v", registered)
	}
	if !hotkeyByID(t, a.SystemHotkeys(), globhotkey.IDBots).Taken {
		t.Fatal("a shortcut another app holds should say so")
	}

	// A taken one leaves the old in force.
	if _, err := a.SaveSystemHotkey(globhotkey.IDVisor, &config.KeyChord{Key: "k", Alt: true}); err == nil {
		t.Fatal("expected a taken shortcut to be refused")
	}
	visor := hotkeyByID(t, a.SystemHotkeys(), globhotkey.IDVisor)
	if registered[globhotkey.IDVisor] != "`" || visor.Taken || visor.Chord.Key != "`" {
		t.Fatalf("the old shortcut should be back: %v %+v", registered, visor)
	}

	list, err := a.SaveSystemHotkey(globhotkey.IDBots, &config.KeyChord{Key: "j", Alt: true})
	if err != nil {
		t.Fatal(err)
	}
	if bots := hotkeyByID(t, list, globhotkey.IDBots); bots.Taken || bots.Chord.Key != "j" || registered[globhotkey.IDBots] != "j" {
		t.Fatalf("rebound: %+v %v", bots, registered)
	}

	list, err = a.SaveSystemHotkey(globhotkey.IDBots, nil)
	if err != nil {
		t.Fatal(err)
	}
	if _, on := registered[globhotkey.IDBots]; on || hotkeyByID(t, list, globhotkey.IDBots).Chord != nil {
		t.Fatal("turning it off should drop it")
	}

	def := globhotkey.DefaultBots()
	registered = stubHotkeys(t)
	if _, err = a.SaveSystemHotkey(globhotkey.IDBots, &def); err != nil {
		t.Fatal(err)
	}
	if cfg := a.GetConfig(); cfg.BotsHotkey != nil || cfg.BotsHotkeyDisabled {
		t.Fatal("the default isn't worth saving")
	}
	if registered[globhotkey.IDBots] != "b" {
		t.Fatal("the default should be registered again")
	}
}
