package agentupdate

import (
	"context"
	"encoding/json"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"qterm/internal/agentcli/core"
	"qterm/internal/update"
)

// Install methods, as shown on each provider row.
const (
	MethodNative          = "native"
	MethodHomebrewCask    = "homebrew-cask"
	MethodHomebrewFormula = "homebrew-formula"
	MethodNpm             = "npm"
	MethodPnpm            = "pnpm"
	MethodBun             = "bun"
	MethodYarn            = "yarn"
	MethodVolta           = "volta"
	MethodMise            = "mise"
	MethodManual          = "manual"
	MethodMissing         = "missing"
)

const (
	homebrewLock          = "homebrew"
	homebrewUpdateTimeout = 60 * time.Second
)

// spec is one update command the app can run itself.
type spec struct {
	Command  string // shown to the user
	Exe      string
	Args     []string
	Lock     string // installs sharing a package manager run one at a time
	Env      map[string]string
	Unset    []string
	Homebrew bool
	// Replaces is the cask that has to go for the one Args installs: the two
	// can't sit side by side.
	Replaces string
	Cask     string
}

// source is a package an update comes from.
type source struct {
	Spec *spec
	// LatestKey caches Latest's answer; "" when there's nothing to ask.
	LatestKey string
	Latest    func(ctx context.Context) string
}

// resolved is what a CLI's install looks like and how to update it.
type resolved struct {
	Installed  bool
	BinaryPath string
	RealPath   string
	Method     string
	// Spec is nil when the install is updated by hand.
	Spec *spec
	// ManualCommand is shown to copy when there's no Spec.
	ManualCommand string
	// LatestKey caches Latest's answer; "" when there's nothing to ask.
	LatestKey string
	Latest    func(ctx context.Context) string
	// Refresh updates the package manager's metadata on an explicit check
	// (`brew update`), once per RefreshKey.
	RefreshKey string
	Refresh    func(ctx context.Context)
	// Switch is the package for the chosen release channel, when the installed
	// one is for another. Worth moving to only while it is the newer.
	Switch *source
}

func noLatest(context.Context) string { return "" }

func normPath(p string) string { return strings.ToLower(filepath.ToSlash(p)) }

func isNixStorePath(p string) bool { return strings.HasPrefix(normPath(p), "/nix/store/") }

func isPnpmGlobalPath(p string) bool {
	n := normPath(p)
	for _, part := range []string{"/.local/share/pnpm/", "/library/pnpm/", "/local/share/pnpm/", "/pnpm/global/"} {
		if strings.Contains(n, part) {
			return true
		}
	}
	return false
}

var (
	bunGlobalRE  = regexp.MustCompile(`/\.bun/bin/[^/]+$`)
	yarnGlobalRE = regexp.MustCompile(`/yarn/(?:data/)?global/node_modules/`)
	miseExeRE    = regexp.MustCompile(`(?:^|/)mise$`)
	miseExecRE   = regexp.MustCompile(`\bmise\s+(?:x|exec)\b`)
	miseToolRE   = regexp.MustCompile(`/mise/installs/([^/]+)/[^/]+$`)
	homebrewRE   = regexp.MustCompile(`(?i)^(.*)/(cellar|caskroom)/([^/]+)/[^/]+/`)
	exactVerRE   = regexp.MustCompile(`^\d+\.\d+\.\d+$`)
	plainWordRE  = regexp.MustCompile(`^[\w./:@=-]+$`)
)

func isBunGlobalPath(p string) bool  { return bunGlobalRE.MatchString(normPath(p)) }
func isYarnGlobalPath(p string) bool { return yarnGlobalRE.MatchString(normPath(p)) }
func isMiseExe(p string) bool        { return miseExeRE.MatchString(normPath(p)) }

func isMisePath(p string) bool {
	n := normPath(p)
	return (strings.Contains(n, "/mise/installs/") && !strings.Contains(n, "/mise/installs/node/")) ||
		strings.Contains(n, "/mise/shims/") ||
		strings.Contains(n, "/mise/command-wrappers/")
}

// npmGlobalPrefix returns the npm prefix a global install of pkg lives under
// (`<prefix>/lib/node_modules/<pkg>/…`), or "" when realPath isn't one.
func npmGlobalPrefix(realPath, pkg string) string {
	slash := filepath.ToSlash(realPath)
	lower := strings.ToLower(slash)
	segment := "/lib/node_modules/" + strings.ToLower(pkg) + "/"
	i := strings.LastIndex(lower, segment)
	if i < 0 || strings.Contains(lower[:i], "/node_modules/") {
		return ""
	}
	// mise tool folders look like npm globals; only those under mise's Node are npm's.
	if m := miseToolRE.FindStringSubmatch(lower[:i]); m != nil && m[1] != "node" {
		return ""
	}
	if i == 0 {
		return "/"
	}
	return slash[:i]
}

type homebrewOwner struct {
	Cask   bool
	Name   string
	Prefix string
}

func homebrewOwnerOf(realPath string) (homebrewOwner, bool) {
	m := homebrewRE.FindStringSubmatch(filepath.ToSlash(realPath))
	if m == nil {
		return homebrewOwner{}, false
	}
	return homebrewOwner{Cask: strings.EqualFold(m[2], "caskroom"), Name: m[3], Prefix: m[1]}, true
}

// quoteWord quotes a word for display when the shell would split it.
func quoteWord(w string) string {
	if plainWordRE.MatchString(w) {
		return w
	}
	return "'" + strings.ReplaceAll(w, "'", `'\''`) + "'"
}

func displayCommand(exe string, args []string) string {
	parts := []string{quoteWord(exe)}
	for _, a := range args {
		parts = append(parts, quoteWord(a))
	}
	return strings.Join(parts, " ")
}

// resolver finds how one CLI was installed.
type resolver struct {
	sys system
}

func (r resolver) npmRegistryLatest(pkg string) func(context.Context) string {
	return func(ctx context.Context) string { return npmRegistryLatest(ctx, r.sys, pkg) }
}

// resolve finds the CLI's binary and decides how it is updated. The order
// matters: a wrapper owned by mise or a read-only store beats the path
// patterns below it, and npm globals under Homebrew's Node belong to npm.
func (r resolver) resolve(ctx context.Context, id string, m core.Maintenance) resolved {
	bin := r.sys.Which(m.Command)
	if bin == "" && m.FallbackPath != nil {
		if p := m.FallbackPath(); p != "" && r.sys.Exists(p) {
			bin = p
		}
	}
	if bin == "" {
		return resolved{Method: MethodMissing, Latest: noLatest}
	}
	real := r.sys.RealPath(bin)
	paths := []string{bin, real}
	pkg := m.NpmPackage

	manual := func(command string) resolved {
		out := resolved{Installed: true, BinaryPath: bin, RealPath: real, Method: MethodManual, ManualCommand: command, Latest: noLatest}
		if pkg != "" {
			out.LatestKey = "npm-registry:" + pkg
			out.Latest = r.npmRegistryLatest(pkg)
		}
		return out
	}

	if res, ok := r.resolveMise(ctx, id, bin, real, m.MiseTool, pkg, manual); ok {
		return res
	}
	if isNixStorePath(bin) || isNixStorePath(real) {
		return manual("")
	}
	// MacPorts owns a root prefix; its updates are always the user's to run.
	if strings.HasPrefix(normPath(real), "/opt/local/") {
		return manual("")
	}

	if n := m.Native; n != nil && n.IsNative != nil && n.IsNative(bin, real) && (pkg == "" || npmGlobalPrefix(real, pkg) == "") {
		if n.RequireWritable && !r.sys.Writable(real) {
			return manual("")
		}
		env := map[string]string{}
		for k, v := range m.Env {
			env[k] = v
		}
		if n.Env != nil {
			for k, v := range n.Env(bin, real) {
				env[k] = v
			}
		}
		url := ""
		if n.LatestURL != nil {
			url = n.LatestURL()
		}
		parse := n.ParseLatest
		key := "native:" + id
		if url != "" {
			key = url
		}
		return resolved{
			Installed: true, BinaryPath: bin, RealPath: real, Method: MethodNative,
			Spec: &spec{
				Command: displayCommand(m.Command, n.Args),
				Exe:     bin, Args: n.Args, Lock: id + "-native", Env: env, Unset: n.Unset,
			},
			LatestKey: key,
			Latest: func(ctx context.Context) string {
				if url == "" || parse == nil {
					return ""
				}
				return parse(r.sys.Get(ctx, url))
			},
		}
	}

	if pkg != "" {
		if res, ok := r.resolveJS(ctx, bin, real, paths, pkg); ok {
			return res
		}
	}

	if owner, ok := homebrewOwnerOf(real); ok {
		if res, ok := r.resolveHomebrew(ctx, bin, real, owner, m); ok {
			return res
		}
	}
	return manual("")
}

func anyPath(paths []string, pred func(string) bool) string {
	for _, p := range paths {
		if pred(p) {
			return p
		}
	}
	return ""
}

func (r resolver) resolveJS(ctx context.Context, bin, real string, paths []string, pkg string) (resolved, bool) {
	base := resolved{Installed: true, BinaryPath: bin, RealPath: real}
	latestTag := pkg + "@latest"

	if bunCmd := anyPath(paths, isBunGlobalPath); bunCmd != "" {
		if bun := r.sys.Which("bun"); bun != "" {
			install := filepath.Dir(filepath.Dir(bunCmd))
			args := []string{"i", "-g", latestTag}
			env := map[string]string{"BUN_INSTALL": install}
			base.Method = MethodBun
			base.Spec = &spec{Command: displayCommand("bun", args), Exe: bun, Args: args, Lock: "bun-global", Env: env}
			base.LatestKey = "bun-global:" + install + ":" + pkg
			base.Latest = func(ctx context.Context) string {
				res := r.sys.Probe(ctx, bun, []string{"outdated", "-g", pkg}, probeOpts{Env: env, OKCodes: []int{0, 1}, Timeout: 20 * time.Second})
				if res.OK {
					if v := parseBunOutdated(res.Stdout, pkg); v != "" {
						return v
					}
				}
				return npmRegistryLatest(ctx, r.sys, pkg)
			}
			return base, true
		}
	}

	if anyPath(paths, isPnpmGlobalPath) != "" {
		if pnpm := r.sys.Which("pnpm"); pnpm != "" {
			args := []string{"add", "-g"}
			// pnpm 10.4+ wants packages with install scripts allowed by name.
			if v := r.sys.Probe(ctx, pnpm, []string{"--version"}, probeOpts{}); v.OK && update.Compare(strings.TrimSpace(v.Stdout), "10.4.0") >= 0 {
				args = append(args, "--allow-build="+pkg)
			}
			args = append(args, latestTag)
			base.Method = MethodPnpm
			base.Spec = &spec{Command: displayCommand("pnpm", args), Exe: pnpm, Args: args, Lock: "pnpm-global"}
			base.LatestKey = "pnpm-global:" + pkg
			base.Latest = func(ctx context.Context) string { return r.pnpmGlobalLatest(ctx, pnpm, pkg) }
			return base, true
		}
	}

	if anyPath(paths, isYarnGlobalPath) != "" {
		if yarn := r.sys.Which("yarn"); yarn != "" {
			args := []string{"global", "add", latestTag}
			base.Method = MethodYarn
			base.Spec = &spec{Command: displayCommand("yarn", args), Exe: yarn, Args: args, Lock: "yarn-global"}
			base.LatestKey = "npm-registry:" + pkg
			base.Latest = r.npmRegistryLatest(pkg)
			return base, true
		}
	}

	if r.isVoltaInstall(bin, real, pkg) {
		if volta := r.sys.Which("volta"); volta != "" {
			args := []string{"install", latestTag}
			base.Method = MethodVolta
			base.Spec = &spec{Command: displayCommand("volta", args), Exe: volta, Args: args, Lock: "volta"}
			base.LatestKey = "npm-registry:" + pkg
			base.Latest = r.npmRegistryLatest(pkg)
			return base, true
		}
	}

	if prefix := npmGlobalPrefix(real, pkg); prefix != "" {
		if npm := r.sys.Which("npm"); npm != "" {
			args := []string{"install", "-g", "--prefix", prefix, latestTag}
			lock := "npm-global:" + normPath(prefix)
			base.Method = MethodNpm
			base.Spec = &spec{Command: displayCommand("npm", args), Exe: npm, Args: args, Lock: lock}
			base.LatestKey = lock + ":" + pkg
			base.Latest = func(ctx context.Context) string { return r.npmGlobalLatest(ctx, npm, prefix, pkg) }
			return base, true
		}
	}
	return resolved{}, false
}

func (r resolver) isVoltaInstall(bin, real, pkg string) bool {
	voltaHome := filepath.Dir(filepath.Dir(bin))
	parts := append([]string{voltaHome, "tools", "image", "packages"}, strings.Split(pkg, "/")...)
	if !r.sys.Exists(filepath.Join(parts...)) {
		return false
	}
	base := filepath.Base(normPath(real))
	if base == "volta-shim" {
		return true
	}
	script := strings.TrimSpace(strings.ReplaceAll(r.sys.ReadSmall(real), "\r\n", "\n"))
	return script == "#!/bin/bash\nvolta run \"$(basename $0)\" \"$@\""
}

type miseInstall struct {
	InstallPath      string  `json:"install_path"`
	RequestedVersion *string `json:"requested_version"`
	Active           bool    `json:"active"`
}

func (r resolver) resolveMise(ctx context.Context, id, bin, real, tool, pkg string, manual func(string) resolved) (resolved, bool) {
	shim := isMiseExe(real)
	looksMise := shim || isMisePath(bin) || isMisePath(real)
	if !shim && !looksMise {
		if w := r.sys.ReadSmall(real); strings.HasPrefix(w, "#!") && miseExecRE.MatchString(w) {
			looksMise = true
		}
	}
	fallback := func() (resolved, bool) {
		if looksMise {
			return manual(""), true
		}
		return resolved{}, false
	}
	if tool == "" {
		return fallback()
	}
	mise := r.sys.Which("mise")
	if mise == "" && shim {
		mise = real
	}
	if mise == "" {
		return fallback()
	}
	target := real
	if shim {
		w := r.sys.Probe(ctx, mise, []string{"which", tool}, probeOpts{})
		target = ""
		if p := strings.TrimSpace(w.Stdout); w.OK && p != "" {
			target = r.sys.RealPath(p)
		}
	}
	if target == "" {
		return fallback()
	}
	ls := r.sys.Probe(ctx, mise, []string{"ls", "--json", "--installed", tool}, probeOpts{})
	if !ls.OK {
		return fallback()
	}
	installs, ok := parseMiseInstalls(ls.Stdout, tool)
	if !ok {
		return fallback()
	}
	normTarget := normPath(target)
	var owning []miseInstall
	for _, it := range installs {
		if it.InstallPath == "" {
			continue
		}
		dir := strings.TrimRight(normPath(r.sys.RealPath(it.InstallPath)), "/") + "/"
		if strings.HasPrefix(normTarget, dir) {
			owning = append(owning, it)
		}
	}
	if len(owning) == 0 {
		return resolved{}, false
	}
	tracksLatest := false
	for _, it := range owning {
		if it.Active && it.RequestedVersion != nil && *it.RequestedVersion == "latest" {
			tracksLatest = true
		}
	}
	// A pinned version is the user's choice; upgrading it is theirs too.
	if !tracksLatest {
		return manual(""), true
	}
	args := []string{"upgrade", tool}
	out := resolved{
		Installed: true, BinaryPath: bin, RealPath: real, Method: MethodMise,
		Spec:      &spec{Command: displayCommand("mise", args), Exe: mise, Args: args, Lock: "mise:" + tool},
		LatestKey: "mise:" + id, Latest: noLatest,
	}
	if pkg != "" {
		out.LatestKey = "npm-registry:" + pkg
		out.Latest = r.npmRegistryLatest(pkg)
	}
	return out, true
}

func parseMiseInstalls(stdout, tool string) ([]miseInstall, bool) {
	var list []miseInstall
	if json.Unmarshal([]byte(stdout), &list) == nil {
		return list, true
	}
	var byTool map[string][]miseInstall
	if json.Unmarshal([]byte(stdout), &byTool) == nil {
		return byTool[tool], true
	}
	return nil, false
}

func (r resolver) resolveHomebrew(ctx context.Context, bin, real string, owner homebrewOwner, m core.Maintenance) (resolved, bool) {
	candidates := []string{}
	if b := r.sys.Which("brew"); b != "" {
		candidates = append(candidates, b)
	}
	if keg := filepath.Join(owner.Prefix, "bin", "brew"); len(candidates) == 0 || candidates[0] != keg {
		candidates = append(candidates, keg)
	}
	brew := ""
	for _, c := range candidates {
		res := r.sys.Probe(ctx, c, []string{"--prefix"}, probeOpts{})
		p := strings.TrimSpace(res.Stdout)
		if res.OK && p != "" && normPath(r.sys.RealPath(p)) == normPath(owner.Prefix) {
			brew = c
			break
		}
	}
	if brew == "" {
		return resolved{}, false
	}
	args := []string{"upgrade", owner.Name}
	method := MethodHomebrewFormula
	kind := "formula"
	if owner.Cask {
		args = []string{"upgrade", "--cask", owner.Name}
		method = MethodHomebrewCask
		kind = "cask"
	}
	return resolved{
		Installed: true, BinaryPath: bin, RealPath: real, Method: method,
		Spec:       &spec{Command: displayCommand("brew", args), Exe: brew, Args: args, Lock: homebrewLock, Homebrew: true},
		LatestKey:  homebrewKey(kind, owner.Name),
		Latest:     r.homebrewLatest(brew, owner.Name, owner.Cask),
		Switch:     r.latestCask(brew, owner, m),
		RefreshKey: "homebrew-update:" + brew,
		Refresh: func(ctx context.Context) {
			cfg := r.sys.Probe(ctx, brew, []string{"config"}, probeOpts{})
			if !cfg.OK || strings.Contains(cfg.Stdout, "HOMEBREW_NO_AUTO_UPDATE: set") {
				return
			}
			r.sys.Probe(ctx, brew, []string{"update", "--auto-update"}, probeOpts{Timeout: homebrewUpdateTimeout})
		},
	}, true
}

func homebrewKey(kind, name string) string { return "homebrew:" + kind + ":" + name }

func (r resolver) homebrewLatest(brew, name string, cask bool) func(context.Context) string {
	return func(ctx context.Context) string {
		info := r.sys.Probe(ctx, brew, []string{"info", "--json=v2", name}, probeOpts{})
		if !info.OK {
			return ""
		}
		return parseHomebrewLatest(info.Stdout, cask)
	}
}

// latestCask is the move to the latest channel's cask. `brew upgrade` never
// leaves the installed cask, so following "latest" from the stable one means
// replacing it. Not the other way: that would be a downgrade.
func (r resolver) latestCask(brew string, owner homebrewOwner, m core.Maintenance) *source {
	stable, latest := m.Casks[core.ChannelStable], m.Casks[core.ChannelLatest]
	if !owner.Cask || latest == "" || owner.Name != stable ||
		m.Channel == nil || m.Channel.Get == nil || m.Channel.Get() != core.ChannelLatest {
		return nil
	}
	install := []string{"install", "--cask", latest}
	return &source{
		Spec: &spec{
			Command: displayCommand("brew", []string{"uninstall", "--cask", stable}) + " && " + displayCommand("brew", install),
			Exe:     brew, Args: install, Lock: homebrewLock, Homebrew: true, Replaces: stable, Cask: latest,
		},
		LatestKey: homebrewKey("cask", latest),
		Latest:    r.homebrewLatest(brew, latest, true),
	}
}

func parseHomebrewLatest(out string, cask bool) string {
	var parsed struct {
		Formulae []struct {
			Versions struct {
				Stable string `json:"stable"`
			} `json:"versions"`
		} `json:"formulae"`
		Casks []struct {
			Version string `json:"version"`
		} `json:"casks"`
	}
	if json.Unmarshal([]byte(out), &parsed) != nil {
		return ""
	}
	v := ""
	if cask {
		if len(parsed.Casks) > 0 {
			v, _, _ = strings.Cut(parsed.Casks[0].Version, ",")
		}
	} else if len(parsed.Formulae) > 0 {
		v = parsed.Formulae[0].Versions.Stable
	}
	v = strings.TrimSpace(v)
	if v == "latest" {
		return ""
	}
	return v
}

// parseOutdatedLatest reads `npm|pnpm outdated --json`. ok is false when the
// output isn't usable; an empty version with ok means already current.
func parseOutdatedLatest(out, pkg string) (string, bool) {
	var parsed map[string]json.RawMessage
	if json.Unmarshal([]byte(out), &parsed) != nil {
		return "", false
	}
	if _, isErr := parsed["error"]; isErr {
		return "", false
	}
	raw, ok := parsed[pkg]
	if !ok {
		return "", true
	}
	type row struct {
		Latest string `json:"latest"`
	}
	var one row
	if json.Unmarshal(raw, &one) != nil {
		var many []row
		if json.Unmarshal(raw, &many) != nil || len(many) == 0 {
			return "", true
		}
		one = many[0]
	}
	return strings.TrimSpace(one.Latest), true
}

func (r resolver) npmGlobalLatest(ctx context.Context, npm, prefix, pkg string) string {
	res := r.sys.Probe(ctx, npm, []string{"outdated", "-g", "--prefix", prefix, "--json", pkg}, probeOpts{OKCodes: []int{0, 1}, Timeout: 25 * time.Second})
	if res.OK {
		if v, ok := parseOutdatedLatest(res.Stdout, pkg); ok {
			if v != "" {
				return v
			}
			// Nothing outdated: what's installed is the newest it would get.
			ls := r.sys.Probe(ctx, npm, []string{"ls", "-g", "--prefix", prefix, "--depth", "0", "--json", pkg}, probeOpts{OKCodes: []int{0, 1}, Timeout: 15 * time.Second})
			if ls.OK {
				var parsed struct {
					Dependencies map[string]struct {
						Version string `json:"version"`
					} `json:"dependencies"`
				}
				if json.Unmarshal([]byte(ls.Stdout), &parsed) == nil {
					if v := strings.TrimSpace(parsed.Dependencies[pkg].Version); v != "" {
						return v
					}
				}
			}
		}
	}
	return npmRegistryLatest(ctx, r.sys, pkg)
}

func (r resolver) pnpmGlobalLatest(ctx context.Context, pnpm, pkg string) string {
	res := r.sys.Probe(ctx, pnpm, []string{"outdated", "-g", "--reporter=silent", "--format", "json", pkg}, probeOpts{OKCodes: []int{0, 1}, Timeout: 25 * time.Second})
	if res.OK {
		if v, ok := parseOutdatedLatest(res.Stdout, pkg); ok {
			if v != "" {
				return v
			}
			ls := r.sys.Probe(ctx, pnpm, []string{"ls", "-g", "--reporter=silent", "--depth", "0", "--json", pkg}, probeOpts{OKCodes: []int{0, 1}, Timeout: 15 * time.Second})
			if ls.OK {
				var parsed []struct {
					Dependencies map[string]struct {
						Version string `json:"version"`
					} `json:"dependencies"`
				}
				if json.Unmarshal([]byte(ls.Stdout), &parsed) == nil && len(parsed) > 0 {
					if v := strings.TrimSpace(parsed[0].Dependencies[pkg].Version); v != "" {
						return v
					}
				}
			}
		}
	}
	return npmRegistryLatest(ctx, r.sys, pkg)
}

// parseBunOutdated reads bun's table: | name | current | update | latest | … |
func parseBunOutdated(out, pkg string) string {
	for _, line := range strings.Split(out, "\n") {
		cells := strings.Split(line, "|")
		if len(cells) != 6 {
			continue
		}
		for i := range cells {
			cells[i] = strings.TrimSpace(cells[i])
		}
		if cells[1] == pkg {
			if v := strings.TrimSpace(strings.TrimSuffix(cells[4], " *")); v != "" {
				return v
			}
		}
	}
	return ""
}

// pinPnpm swaps pnpm's `@latest` for the exact version, so a release-age
// rule doesn't quietly resolve back to the one already installed.
func pinPnpm(s *spec, pkg, latest string) *spec {
	if s == nil || s.Lock != "pnpm-global" || pkg == "" || !exactVerRE.MatchString(latest) {
		return s
	}
	out := *s
	out.Args = append([]string(nil), s.Args...)
	for i, a := range out.Args {
		if a == pkg+"@latest" {
			out.Args[i] = pkg + "@" + latest
			out.Command = displayCommand("pnpm", out.Args)
			return &out
		}
	}
	return s
}

// npmRegistryLatest is the package's `latest` dist-tag.
func npmRegistryLatest(ctx context.Context, sys system, pkg string) string {
	body := sys.Get(ctx, "https://registry.npmjs.org/"+strings.ReplaceAll(pkg, "/", "%2F")+"/latest")
	var parsed struct {
		Version string `json:"version"`
	}
	if json.Unmarshal(body, &parsed) != nil {
		return ""
	}
	return strings.TrimSpace(parsed.Version)
}
