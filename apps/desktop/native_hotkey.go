//go:build !engine

package main

import (
	"errors"
	"fmt"
	"strings"
	"sync"

	"qterm/internal/config"
	"qterm/internal/globhotkey"
)

// SystemHotkey is a shortcut that works from any app, as Settings shows it.
type SystemHotkey struct {
	ID string `json:"id"`
	// Chord is nil while the shortcut is off.
	Chord   *config.KeyChord `json:"chord"`
	Default config.KeyChord  `json:"default"`
	// Taken: the system wouldn't give it to the app, usually because another
	// one holds it.
	Taken bool `json:"taken"`
}

// systemHotkeySpec is where one shortcut is saved and what it does.
type systemHotkeySpec struct {
	id    string
	def   func() config.KeyChord
	saved func(cfg *config.AppConfig) (chord **config.KeyChord, off *bool)
	run   func(a *App)
}

var systemHotkeys = []systemHotkeySpec{
	{
		id: globhotkey.IDVisor, def: globhotkey.Default,
		saved: func(cfg *config.AppConfig) (**config.KeyChord, *bool) {
			return &cfg.GlobalHotkey, &cfg.GlobalHotkeyDisabled
		},
		run: func(a *App) { a.toggleWindow() },
	},
	{
		id: globhotkey.IDQuickEntry, def: globhotkey.DefaultQuickEntry,
		saved: func(cfg *config.AppConfig) (**config.KeyChord, *bool) {
			return &cfg.QuickEntryHotkey, &cfg.QuickEntryHotkeyDisabled
		},
		run: func(a *App) { a.toggleQuickEntry() },
	},
	{
		id: globhotkey.IDBots, def: globhotkey.DefaultBots,
		saved: func(cfg *config.AppConfig) (**config.KeyChord, *bool) {
			return &cfg.BotsHotkey, &cfg.BotsHotkeyDisabled
		},
		run: func(a *App) { a.onBotsHotkey() },
	},
}

// Registering goes through these so tests don't take the machine's shortcuts.
var (
	registerHotkey   = globhotkey.RegisterNamed
	unregisterHotkey = globhotkey.UnregisterNamed
)

type hotkeyTaken struct {
	mu  sync.Mutex
	ids map[string]bool
}

func (h *hotkeyTaken) set(id string, taken bool) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.ids == nil {
		h.ids = map[string]bool{}
	}
	h.ids[id] = taken
}

func (h *hotkeyTaken) has(id string) bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	return h.ids[id]
}

// chord is what the user set, the default when they set none, or nil for off.
func (s systemHotkeySpec) chord(cfg config.AppConfig) *config.KeyChord {
	saved, off := s.saved(&cfg)
	if c := *saved; c != nil && strings.TrimSpace(c.Key+strings.Join(c.Codes, "")) != "" {
		return c
	}
	if *off {
		return nil
	}
	def := s.def()
	return &def
}

// register puts a chord in force, or takes the shortcut off with nil.
func (a *App) registerSystemHotkey(s systemHotkeySpec, chord *config.KeyChord) error {
	if chord == nil {
		unregisterHotkey(s.id)
		a.hotkeysTaken.set(s.id, false)
		return nil
	}
	err := registerHotkey(s.id, *chord, func() { s.run(a) })
	a.hotkeysTaken.set(s.id, err != nil)
	return err
}

func (a *App) initSystemHotkeys() {
	cfg := a.GetConfig()
	for _, s := range systemHotkeys {
		// One another app holds stays as set; Settings says so.
		_ = a.registerSystemHotkey(s, s.chord(cfg))
	}
}

// SystemHotkeys lists the shortcuts that work from any app.
func (a *App) SystemHotkeys() []SystemHotkey {
	cfg := a.GetConfig()
	out := make([]SystemHotkey, 0, len(systemHotkeys))
	for _, s := range systemHotkeys {
		out = append(out, SystemHotkey{ID: s.id, Chord: s.chord(cfg), Default: s.def(), Taken: a.hotkeysTaken.has(s.id)})
	}
	return out
}

// SaveSystemHotkey sets a shortcut that works from any app; nil turns it off.
// One the system won't give leaves the shortcut as it was.
func (a *App) SaveSystemHotkey(id string, chord *config.KeyChord) ([]SystemHotkey, error) {
	for _, s := range systemHotkeys {
		if s.id != id {
			continue
		}
		before := s.chord(a.GetConfig())
		if err := a.registerSystemHotkey(s, chord); err != nil {
			_ = a.registerSystemHotkey(s, before)
			if errors.Is(err, globhotkey.ErrUnsupported) {
				return a.SystemHotkeys(), errors.New("Use a letter, number, Space or ` with a modifier")
			}
			return a.SystemHotkeys(), errors.New("Another app already uses that shortcut")
		}
		err := a.store.Update(func(cfg *config.AppConfig) {
			saved, off := s.saved(cfg)
			*off = chord == nil
			*saved = chord
			if chord != nil && globhotkey.ChordEqual(*chord, s.def()) {
				*saved = nil
			}
		})
		return a.SystemHotkeys(), err
	}
	return a.SystemHotkeys(), fmt.Errorf("unknown shortcut %q", id)
}
