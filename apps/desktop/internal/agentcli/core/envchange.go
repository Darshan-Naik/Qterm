package core

import (
	"maps"
	"slices"
	"strings"
)

// EnvChange is what an agent is started with besides the environment it would
// have had: variables set, and ones taken out. The zero value changes nothing.
type EnvChange struct {
	Set   map[string]string
	Unset []string
}

// Empty reports whether it changes nothing.
func (c EnvChange) Empty() bool { return len(c.Set) == 0 && len(c.Unset) == 0 }

// Apply returns env with the change made.
func (c EnvChange) Apply(env []string) []string {
	if c.Empty() {
		return env
	}
	out := make([]string, 0, len(env)+len(c.Set))
	for _, kv := range env {
		key, _, _ := strings.Cut(kv, "=")
		if _, set := c.Set[key]; set || slices.Contains(c.Unset, key) {
			continue
		}
		out = append(out, kv)
	}
	for _, key := range slices.Sorted(maps.Keys(c.Set)) {
		out = append(out, key+"="+c.Set[key])
	}
	return out
}

// Typed puts the change in front of a command typed into the user's shell,
// whichever shell that is. has looks up what the shell sets by itself: what is
// right there already isn't typed.
func (c EnvChange) Typed(command string, has Env) string {
	if has == nil {
		has = func(string) string { return "" }
	}
	var unset, set []string
	for _, key := range c.Unset {
		if has(key) != "" {
			unset = append(unset, "-u "+key)
		}
	}
	for _, key := range slices.Sorted(maps.Keys(c.Set)) {
		if has(key) != c.Set[key] {
			set = append(set, key+"="+ShellQuote(c.Set[key]))
		}
	}
	if len(unset)+len(set) == 0 {
		return command
	}
	return "env " + strings.Join(append(append(unset, set...), command), " ")
}
