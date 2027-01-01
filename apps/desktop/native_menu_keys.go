//go:build !engine

package main

import (
	"strings"

	"qterm/internal/config"

	"github.com/wailsapp/wails/v3/pkg/application"
)

// The menu shows, and answers to, the key the user gave a command: a fixed
// accelerator would keep the default working after it was changed, and take
// the key before whatever it was given to instead.

// acceleratorKeys names keys by their physical code, for chords typed with a
// modifier that changes the character.
var acceleratorKeys = map[string]string{
	"Backquote": "`", "Minus": "-", "Equal": "=", "BracketLeft": "[", "BracketRight": "]",
	"Backslash": "\\", "Semicolon": ";", "Quote": "'", "Comma": ",", "Period": ".", "Slash": "/",
	"Space": "space", "Tab": "tab", "Enter": "enter", "Backspace": "backspace", "Escape": "escape",
	"ArrowLeft": "left", "ArrowRight": "right", "ArrowUp": "up", "ArrowDown": "down",
}

// accelerator writes a chord as a menu accelerator, or "" when a menu can't
// show it.
func accelerator(c config.KeyChord) string {
	key := ""
	for _, code := range c.Codes {
		if name, ok := acceleratorKeys[code]; ok {
			key = name
		} else if letter, ok := strings.CutPrefix(code, "Key"); ok && len(letter) == 1 {
			key = strings.ToLower(letter)
		} else if digit, ok := strings.CutPrefix(code, "Digit"); ok && len(digit) == 1 {
			key = digit
		}
		if key != "" {
			break
		}
	}
	if key == "" {
		if name, ok := acceleratorKeys[c.Key]; ok {
			key = name
		} else if len(c.Key) == 1 && c.Key != "+" && c.Key != " " {
			key = strings.ToLower(c.Key)
		} else {
			return ""
		}
	}
	var parts []string
	switch {
	case c.CtrlOnly:
		parts = append(parts, "Ctrl")
	case c.MetaOrCtrl:
		parts = append(parts, "CmdOrCtrl")
	}
	if c.Alt {
		parts = append(parts, "Option")
	}
	if c.Shift {
		parts = append(parts, "Shift")
	}
	if len(parts) == 0 {
		return ""
	}
	return strings.Join(append(parts, key), "+")
}

// withMenuKey puts a command's current key on its menu item.
func (a *App) withMenuKey(item *application.MenuItem, shortcutID, def string) *application.MenuItem {
	if keys := a.menuAccelerator(shortcutID, def); keys != "" {
		item.SetAccelerator(keys)
	}
	return item
}

// menuAccelerator is a command's key in the menu: the user's, else def.
func (a *App) menuAccelerator(shortcutID, def string) string {
	chords := a.GetConfig().Keybindings[shortcutID]
	if len(chords) == 0 {
		return def
	}
	return accelerator(chords[0])
}
