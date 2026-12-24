package core

import (
	"context"
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"time"
)

// Whether an agent's CLI is signed in. The checks look only at whether
// credentials are there, never at what they hold.
const (
	AuthConnected   = "connected"
	AuthNotSignedIn = "not-signed-in"
	AuthUnknown     = "unknown"
)

const keychainCheckTimeout = 1500 * time.Millisecond

// Auth is one agent's sign-in state. Detail is an account or "API key".
type Auth struct {
	Status string
	Detail string
}

// Env looks up a variable in the user's shell environment.
type Env func(key string) string

// AuthChecker is implemented by adapters that can tell whether their CLI is
// signed in, without starting a conversation.
type AuthChecker interface {
	Auth(env Env) Auth
}

// AuthOf returns an adapter's sign-in state, unknown when it can't tell.
func AuthOf(a Adapter, env Env) Auth {
	if c, ok := a.(AuthChecker); ok && c != nil {
		return c.Auth(env)
	}
	return Auth{Status: AuthUnknown}
}

// AuthSpec says where a CLI leaves its credentials. Paths may start with ~/.
type AuthSpec struct {
	// Files that exist and aren't empty once signed in.
	Files []string
	// JSONFiles hold an object that has entries once signed in.
	JSONFiles []string
	// JSONDirs hold a .json file per account.
	JSONDirs []string
	// Keychain service names.
	Keychain []string
	// EnvKeys are API keys that work instead of signing in.
	EnvKeys []string
	// Partial: the CLI may keep a login somewhere else too, so finding none
	// says nothing.
	Partial bool
}

// Known reports whether the spec has anything to look at.
func (s AuthSpec) Known() bool {
	return len(s.Files)+len(s.JSONFiles)+len(s.JSONDirs)+len(s.Keychain)+len(s.EnvKeys) > 0
}

// Check looks for the credentials, cheapest first.
func (s AuthSpec) Check(env Env) Auth {
	if !s.Known() {
		return Auth{Status: AuthUnknown}
	}
	for _, p := range s.Files {
		if nonEmptyFile(ExpandHome(p)) {
			return Auth{Status: AuthConnected}
		}
	}
	for _, p := range s.JSONFiles {
		if len(ReadJSONObject(ExpandHome(p))) > 0 {
			return Auth{Status: AuthConnected}
		}
	}
	for _, p := range s.JSONDirs {
		files, _ := filepath.Glob(filepath.Join(ExpandHome(p), "*.json"))
		for _, f := range files {
			if nonEmptyFile(f) {
				return Auth{Status: AuthConnected}
			}
		}
	}
	if a, ok := APIKeyAuth(env, s.EnvKeys...); ok {
		return a
	}
	for _, service := range s.Keychain {
		if KeychainHas(service) {
			return Auth{Status: AuthConnected}
		}
	}
	if s.Partial {
		return Auth{Status: AuthUnknown}
	}
	return Auth{Status: AuthNotSignedIn}
}

// APIKeyAuth is the sign-in state when one of the API keys is set.
func APIKeyAuth(env Env, keys ...string) (Auth, bool) {
	if env == nil {
		return Auth{}, false
	}
	for _, key := range keys {
		if strings.TrimSpace(env(key)) != "" {
			return Auth{Status: AuthConnected, Detail: "API key"}, true
		}
	}
	return Auth{}, false
}

// KeychainHas reports whether the login keychain has an item for service. It
// reads the item's attributes only, so macOS never asks to unlock anything.
func KeychainHas(service string) bool {
	if runtime.GOOS != "darwin" {
		return false
	}
	ctx, cancel := context.WithTimeout(context.Background(), keychainCheckTimeout)
	defer cancel()
	return exec.CommandContext(ctx, "/usr/bin/security", "find-generic-password", "-s", service).Run() == nil
}

func nonEmptyFile(path string) bool {
	st, err := os.Stat(path)
	return err == nil && !st.IsDir() && st.Size() > 0
}

// ReadJSONObject reads a JSON object from disk, nil when it isn't one.
func ReadJSONObject(path string) map[string]any {
	b, err := os.ReadFile(path)
	if err != nil {
		return nil
	}
	var out map[string]any
	if json.Unmarshal(b, &out) != nil {
		return nil
	}
	return out
}

// ExpandHome resolves a leading ~/ to the user's home.
func ExpandHome(path string) string {
	if rest, ok := strings.CutPrefix(path, "~/"); ok {
		return filepath.Join(UserHomeDir(), rest)
	}
	return path
}
