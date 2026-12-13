package computeruse

import "strings"

var modifierAliases = map[string]string{
	"cmd": "cmd", "command": "cmd", "meta": "cmd", "cmdorctrl": "cmd",
	"ctrl": "ctrl", "control": "ctrl",
	"alt": "alt", "option": "alt", "opt": "alt",
	"shift": "shift",
}

var keyAliases = map[string]string{"esc": "escape", "delete": "backspace"}

type blockedCombo struct {
	modifiers []string
	key       string
	effect    string
}

var blockedCombos = []blockedCombo{
	{[]string{"cmd", "ctrl"}, "q", "lock the screen"},
	{[]string{"cmd", "shift"}, "q", "log out"},
	{[]string{"alt", "cmd"}, "escape", "open the Force Quit window"},
	{[]string{"cmd", "shift"}, "backspace", "empty the Trash"},
	{[]string{"cmd"}, "q", "quit the app"},
}

// BlockedEffect returns a human reason when a key combo must be refused.
func BlockedEffect(combo string) string {
	modifiers := map[string]struct{}{}
	key := ""
	for _, part := range strings.Split(strings.ToLower(combo), "+") {
		part = strings.TrimSpace(part)
		if m, ok := modifierAliases[part]; ok {
			modifiers[m] = struct{}{}
			continue
		}
		if a, ok := keyAliases[part]; ok {
			key = a
		} else {
			key = part
		}
	}
	for _, blocked := range blockedCombos {
		if blocked.key != key || len(blocked.modifiers) != len(modifiers) {
			continue
		}
		match := true
		for _, m := range blocked.modifiers {
			if _, ok := modifiers[m]; !ok {
				match = false
				break
			}
		}
		if match {
			return blocked.effect
		}
	}
	return ""
}
