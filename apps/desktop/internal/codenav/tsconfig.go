package codenav

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"

	"qterm/internal/jsonc"
)

// pathAlias is one entry of a config's "paths": an import written as
// prefix + anything + suffix is looked for at each target, with what the star
// matched put in place of the target's.
type pathAlias struct {
	prefix, suffix string
	wildcard       bool
	targets        []string // absolute
}

// pathConfig is how a config says non-relative imports are found.
type pathConfig struct {
	baseURL string // absolute, "" when unset
	aliases []pathAlias
}

// candidates are the paths a non-relative import may mean, best first.
func (c *pathConfig) candidates(specifier string) []string {
	if c == nil {
		return nil
	}
	var out []string
	for _, a := range c.aliases {
		star, ok := a.match(specifier)
		if !ok {
			continue
		}
		for _, t := range a.targets {
			out = append(out, strings.Replace(t, "*", star, 1))
		}
	}
	if c.baseURL != "" {
		out = append(out, filepath.Join(c.baseURL, filepath.FromSlash(specifier)))
	}
	return out
}

func (a pathAlias) match(specifier string) (star string, ok bool) {
	if !a.wildcard {
		return "", specifier == a.prefix
	}
	if len(specifier) < len(a.prefix)+len(a.suffix) ||
		!strings.HasPrefix(specifier, a.prefix) || !strings.HasSuffix(specifier, a.suffix) {
		return "", false
	}
	return specifier[len(a.prefix) : len(specifier)-len(a.suffix)], true
}

type configFile struct {
	Extends         json.RawMessage `json:"extends"`
	CompilerOptions struct {
		BaseURL string              `json:"baseUrl"`
		Paths   map[string][]string `json:"paths"`
	} `json:"compilerOptions"`
	References []struct {
		Path string `json:"path"`
	} `json:"references"`
}

// configHops bounds how far extends and references are followed.
const configHops = 4

// readPathConfig reads a tsconfig's paths. A config often has none itself: it
// extends one that does, or only lists the project's real ones as references.
func readPathConfig(file string, hops int) *pathConfig {
	if hops <= 0 {
		return nil
	}
	if st, err := os.Stat(file); err == nil && st.IsDir() {
		file = filepath.Join(file, "tsconfig.json")
	}
	raw, err := os.ReadFile(file)
	if err != nil {
		return nil
	}
	var cfg configFile
	if jsonc.Unmarshal(raw, &cfg) != nil {
		return nil
	}
	dir := filepath.Dir(file)
	opts := cfg.CompilerOptions
	if opts.BaseURL != "" || len(opts.Paths) > 0 {
		out := &pathConfig{}
		base := dir
		if opts.BaseURL != "" {
			base = filepath.Join(dir, filepath.FromSlash(opts.BaseURL))
			out.baseURL = base
		}
		for pattern, targets := range opts.Paths {
			a := pathAlias{}
			a.prefix, a.suffix, a.wildcard = strings.Cut(pattern, "*")
			for _, t := range targets {
				a.targets = append(a.targets, filepath.Join(base, filepath.FromSlash(t)))
			}
			out.aliases = append(out.aliases, a)
		}
		return out
	}
	var next []string
	var one string
	var many []string
	if json.Unmarshal(cfg.Extends, &one) == nil && one != "" {
		many = []string{one}
	} else {
		_ = json.Unmarshal(cfg.Extends, &many)
	}
	for _, e := range many {
		// A package's shared config can't know this project's folders.
		if !isRelative(e) {
			continue
		}
		p := filepath.Join(dir, filepath.FromSlash(e))
		if !isFile(p) {
			p += ".json"
		}
		next = append(next, p)
	}
	for _, r := range cfg.References {
		next = append(next, filepath.Join(dir, filepath.FromSlash(r.Path)))
	}
	for _, p := range next {
		if found := readPathConfig(p, hops-1); found != nil {
			return found
		}
	}
	return nil
}

// pathConfigs finds the config that applies to a file, remembering folders it
// has looked in. It lives for one question, so an edited config is never stale.
type pathConfigs struct {
	root  string
	byDir map[string]*pathConfig
}

func newPathConfigs(root string) *pathConfigs {
	return &pathConfigs{root: filepath.Clean(root), byDir: map[string]*pathConfig{}}
}

// forFile is the nearest config with paths, from the file's folder up to the
// project's root (a monorepo's packages each have their own).
func (c *pathConfigs) forFile(path string) *pathConfig { return c.forDir(filepath.Dir(path)) }

func (c *pathConfigs) forDir(dir string) *pathConfig {
	if found, ok := c.byDir[dir]; ok {
		return found
	}
	var found *pathConfig
	for _, name := range []string{"tsconfig.json", "jsconfig.json"} {
		if found = readPathConfig(filepath.Join(dir, name), configHops); found != nil {
			break
		}
	}
	if found == nil && dir != c.root && strings.HasPrefix(dir, c.root+string(filepath.Separator)) {
		found = c.forDir(filepath.Dir(dir))
	}
	c.byDir[dir] = found
	return found
}

// resolve is the file an import written in fromPath loads, or "" for a
// package or something not on disk.
func (c *pathConfigs) resolve(fromPath, specifier string) string {
	specifier = bareSpecifier(specifier)
	if specifier == "" {
		return ""
	}
	if isRelative(specifier) {
		return moduleFile(filepath.Join(filepath.Dir(fromPath), filepath.FromSlash(specifier)))
	}
	for _, candidate := range c.forFile(fromPath).candidates(specifier) {
		if found := moduleFile(candidate); found != "" {
			return found
		}
	}
	return ""
}
