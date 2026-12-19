package agentupdate

import (
	"context"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"qterm/internal/agentcli/core"
)

// fakeSys answers from maps instead of the machine.
type fakeSys struct {
	which    map[string]string
	real     map[string]string
	exists   map[string]bool
	writable map[string]bool
	files    map[string]string
	probes   map[string]probeResult // "exe arg arg"
	gets     map[string]string
}

func (f fakeSys) Which(n string) string { return f.which[n] }
func (f fakeSys) RealPath(p string) string {
	if r, ok := f.real[p]; ok {
		return r
	}
	return p
}
func (f fakeSys) Exists(p string) bool      { return f.exists[p] }
func (f fakeSys) Writable(p string) bool    { return f.writable[p] }
func (f fakeSys) ReadSmall(p string) string { return f.files[p] }
func (f fakeSys) Probe(_ context.Context, exe string, args []string, _ probeOpts) probeResult {
	return f.probes[strings.Join(append([]string{exe}, args...), " ")]
}
func (f fakeSys) Get(_ context.Context, url string) []byte {
	if b, ok := f.gets[url]; ok {
		return []byte(b)
	}
	return nil
}

func testMaintenance() core.Maintenance {
	return core.Maintenance{
		Command:    "tool",
		NpmPackage: "@acme/tool",
		MiseTool:   "tool",
		Native: &core.NativeUpdate{
			Args:        []string{"update"},
			IsNative:    func(_, real string) bool { return strings.Contains(real, "/.local/share/tool/") },
			LatestURL:   func() string { return "https://example.test/latest" },
			ParseLatest: func(b []byte) string { return strings.TrimSpace(string(b)) },
		},
	}
}

func TestResolveMissing(t *testing.T) {
	r := resolver{sys: fakeSys{}}.resolve(context.Background(), "tool", testMaintenance())
	if r.Installed || r.Method != MethodMissing {
		t.Fatalf("got %+v", r)
	}
}

func TestResolveFallbackPath(t *testing.T) {
	m := testMaintenance()
	m.FallbackPath = func() string { return "/home/u/.local/bin/tool" }
	sys := fakeSys{
		exists: map[string]bool{"/home/u/.local/bin/tool": true},
		real:   map[string]string{"/home/u/.local/bin/tool": "/home/u/.local/share/tool/versions/1.0.0"},
	}
	r := resolver{sys: sys}.resolve(context.Background(), "tool", m)
	if r.Method != MethodNative || r.BinaryPath != "/home/u/.local/bin/tool" {
		t.Fatalf("got %+v", r)
	}
}

func TestResolveNative(t *testing.T) {
	sys := fakeSys{
		which: map[string]string{"tool": "/home/u/.local/bin/tool"},
		real:  map[string]string{"/home/u/.local/bin/tool": "/home/u/.local/share/tool/versions/1.2.3"},
		gets:  map[string]string{"https://example.test/latest": "1.3.0\n"},
	}
	r := resolver{sys: sys}.resolve(context.Background(), "tool", testMaintenance())
	if r.Method != MethodNative || r.Spec == nil {
		t.Fatalf("got %+v", r)
	}
	if r.Spec.Command != "tool update" || r.Spec.Exe != "/home/u/.local/bin/tool" || r.Spec.Lock != "tool-native" {
		t.Fatalf("spec %+v", r.Spec)
	}
	if v := r.Latest(context.Background()); v != "1.3.0" {
		t.Fatalf("latest %q", v)
	}
}

func TestResolveNativeNeedsWritable(t *testing.T) {
	m := testMaintenance()
	m.Native.RequireWritable = true
	sys := fakeSys{
		which: map[string]string{"tool": "/home/u/.local/bin/tool"},
		real:  map[string]string{"/home/u/.local/bin/tool": "/home/u/.local/share/tool/bin"},
	}
	r := resolver{sys: sys}.resolve(context.Background(), "tool", m)
	if r.Method != MethodManual || r.Spec != nil {
		t.Fatalf("got %+v", r)
	}
}

func TestResolveNpmGlobal(t *testing.T) {
	sys := fakeSys{
		which: map[string]string{"tool": "/opt/homebrew/bin/tool", "npm": "/opt/homebrew/bin/npm"},
		real:  map[string]string{"/opt/homebrew/bin/tool": "/opt/homebrew/lib/node_modules/@acme/tool/bin/tool.js"},
	}
	r := resolver{sys: sys}.resolve(context.Background(), "tool", testMaintenance())
	if r.Method != MethodNpm || r.Spec == nil {
		t.Fatalf("got %+v", r)
	}
	want := "npm install -g --prefix /opt/homebrew @acme/tool@latest"
	if r.Spec.Command != want {
		t.Fatalf("command %q, want %q", r.Spec.Command, want)
	}
}

func TestResolvePnpmAllowsBuild(t *testing.T) {
	sys := fakeSys{
		which:  map[string]string{"tool": "/Users/u/Library/pnpm/tool", "pnpm": "/usr/local/bin/pnpm"},
		probes: map[string]probeResult{"/usr/local/bin/pnpm --version": {OK: true, Stdout: "10.6.1\n"}},
	}
	r := resolver{sys: sys}.resolve(context.Background(), "tool", testMaintenance())
	if r.Method != MethodPnpm {
		t.Fatalf("got %+v", r)
	}
	if got := strings.Join(r.Spec.Args, " "); got != "add -g --allow-build=@acme/tool @acme/tool@latest" {
		t.Fatalf("args %q", got)
	}
	pinned := pinPnpm(r.Spec, "@acme/tool", "2.0.1")
	if got := strings.Join(pinned.Args, " "); got != "add -g --allow-build=@acme/tool @acme/tool@2.0.1" {
		t.Fatalf("pinned %q", got)
	}
	if strings.Join(r.Spec.Args, " ") == strings.Join(pinned.Args, " ") {
		t.Fatal("pinning changed the original spec")
	}
}

func TestResolveHomebrewCask(t *testing.T) {
	sys := fakeSys{
		which: map[string]string{"tool": "/opt/homebrew/bin/tool", "brew": "/opt/homebrew/bin/brew"},
		real:  map[string]string{"/opt/homebrew/bin/tool": "/opt/homebrew/Caskroom/tool/1.2.3/tool"},
		probes: map[string]probeResult{
			"/opt/homebrew/bin/brew --prefix":            {OK: true, Stdout: "/opt/homebrew\n"},
			"/opt/homebrew/bin/brew info --json=v2 tool": {OK: true, Stdout: `{"casks":[{"version":"1.4.0,abc"}]}`},
		},
	}
	m := testMaintenance()
	m.NpmPackage = ""
	r := resolver{sys: sys}.resolve(context.Background(), "tool", m)
	if r.Method != MethodHomebrewCask || r.Spec == nil || r.Spec.Command != "brew upgrade --cask tool" || !r.Spec.Homebrew {
		t.Fatalf("got %+v / %+v", r, r.Spec)
	}
	if v := r.Latest(context.Background()); v != "1.4.0" {
		t.Fatalf("latest %q", v)
	}
}

func TestResolveHomebrewOtherPrefixIsManual(t *testing.T) {
	sys := fakeSys{
		which: map[string]string{"tool": "/usr/local/bin/tool", "brew": "/opt/homebrew/bin/brew"},
		real:  map[string]string{"/usr/local/bin/tool": "/usr/local/Cellar/tool/1.0/bin/tool"},
		probes: map[string]probeResult{
			"/opt/homebrew/bin/brew --prefix": {OK: true, Stdout: "/opt/homebrew\n"},
		},
	}
	m := testMaintenance()
	m.NpmPackage = ""
	r := resolver{sys: sys}.resolve(context.Background(), "tool", m)
	if r.Method != MethodManual {
		t.Fatalf("got %+v", r)
	}
}

func TestResolveNixIsManual(t *testing.T) {
	sys := fakeSys{
		which: map[string]string{"tool": "/run/current-system/sw/bin/tool"},
		real:  map[string]string{"/run/current-system/sw/bin/tool": "/nix/store/abc-tool/bin/tool"},
	}
	r := resolver{sys: sys}.resolve(context.Background(), "tool", testMaintenance())
	if r.Method != MethodManual || r.LatestKey != "npm-registry:@acme/tool" {
		t.Fatalf("got %+v", r)
	}
}

func TestResolveMise(t *testing.T) {
	bin := "/Users/u/.local/share/mise/installs/tool/latest/bin/tool"
	sys := fakeSys{
		which: map[string]string{"tool": bin, "mise": "/opt/homebrew/bin/mise"},
		probes: map[string]probeResult{
			"/opt/homebrew/bin/mise ls --json --installed tool": {OK: true, Stdout: `[{"install_path":"/Users/u/.local/share/mise/installs/tool/latest","requested_version":"latest","active":true}]`},
		},
	}
	r := resolver{sys: sys}.resolve(context.Background(), "tool", testMaintenance())
	if r.Method != MethodMise || r.Spec == nil || r.Spec.Command != "mise upgrade tool" {
		t.Fatalf("got %+v", r)
	}

	pinned := sys
	pinned.probes = map[string]probeResult{
		"/opt/homebrew/bin/mise ls --json --installed tool": {OK: true, Stdout: `{"tool":[{"install_path":"/Users/u/.local/share/mise/installs/tool/latest","requested_version":"1.2.3","active":true}]}`},
	}
	r = resolver{sys: pinned}.resolve(context.Background(), "tool", testMaintenance())
	if r.Method != MethodManual {
		t.Fatalf("pinned mise got %+v", r)
	}
}

func TestNpmGlobalPrefix(t *testing.T) {
	cases := map[string]string{
		"/usr/local/lib/node_modules/@acme/tool/cli.js":                                   "/usr/local",
		"/Users/u/.nvm/versions/node/v20/lib/node_modules/@acme/tool/cli.js":              "/Users/u/.nvm/versions/node/v20",
		"/Users/u/proj/node_modules/x/lib/node_modules/@acme/tool/cli.js":                 "",
		"/Users/u/.local/share/mise/installs/tool/1.0/lib/node_modules/@acme/tool/cli.js": "",
		"/Users/u/.local/share/mise/installs/node/20/lib/node_modules/@acme/tool/cli.js":  "/Users/u/.local/share/mise/installs/node/20",
		"/opt/tool/bin/tool": "",
	}
	for in, want := range cases {
		if got := npmGlobalPrefix(in, "@acme/tool"); got != want {
			t.Errorf("npmGlobalPrefix(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestParsers(t *testing.T) {
	if v, ok := parseOutdatedLatest(`{"@acme/tool":{"current":"1.0.0","latest":"1.1.0"}}`, "@acme/tool"); !ok || v != "1.1.0" {
		t.Fatalf("outdated %q %v", v, ok)
	}
	if v, ok := parseOutdatedLatest(`{}`, "@acme/tool"); !ok || v != "" {
		t.Fatalf("current %q %v", v, ok)
	}
	if _, ok := parseOutdatedLatest(`{"error":{}}`, "@acme/tool"); ok {
		t.Fatal("error output read as an answer")
	}
	bun := "| Package | Current | Update | Latest |\n| @acme/tool | 1.0.0 | 1.0.0 | 1.2.0 * |"
	if v := parseBunOutdated(bun, "@acme/tool"); v != "1.2.0" {
		t.Fatalf("bun %q", v)
	}
	if v := parseHomebrewLatest(`{"formulae":[{"versions":{"stable":"2.0.0"}}]}`, false); v != "2.0.0" {
		t.Fatalf("formula %q", v)
	}
	if v := parseHomebrewLatest(`{"casks":[{"version":"latest"}]}`, true); v != "" {
		t.Fatalf("cask latest %q", v)
	}
}

func TestDeriveStatus(t *testing.T) {
	cases := []struct {
		installed                  bool
		current, latest, min, want string
	}{
		{false, "", "", "", StatusNotInstalled},
		{true, "", "1.0.0", "", StatusUnknown},
		{true, "1.0.0", "1.1.0", "", StatusUpdateAvailable},
		{true, "1.0.0", "1.1.0", "1.0.5", StatusRequiredUpdate},
		{true, "1.1.0", "1.1.0", "1.0.5", StatusUpToDate},
		{true, "1.2.0", "1.1.0", "", StatusUpToDate},
		{true, "1.0.0", "", "", StatusUnknown},
	}
	for _, c := range cases {
		if got := deriveStatus(c.installed, c.current, c.latest, c.min); got != c.want {
			t.Errorf("deriveStatus(%v,%q,%q,%q) = %q, want %q", c.installed, c.current, c.latest, c.min, got, c.want)
		}
	}
}

func TestFailureReason(t *testing.T) {
	stderr := "npm error code EACCES\nnpm error syscall rename\nnpm error path /usr/local/lib\nnpm error permission denied, rename\nnpm error A complete log of this run can be found in x"
	if got := failureReason("", stderr); got != "npm error permission denied, rename" {
		t.Fatalf("npm reason %q", got)
	}
	if got := failureReason("fetching\n\x1b[31mError: network down\x1b[0m\n", ""); got != "Error: network down" {
		t.Fatalf("plain reason %q", got)
	}
}

func TestLatestCacheSharesAndRemembers(t *testing.T) {
	c := newLatestCache()
	var calls int32
	release := make(chan struct{})
	fetch := func(context.Context) string {
		atomic.AddInt32(&calls, 1)
		<-release
		return "1.0.0"
	}
	var wg sync.WaitGroup
	for i := 0; i < 3; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if v := c.lookup(context.Background(), "k", fetch, false, true); v != "1.0.0" {
				t.Errorf("got %q", v)
			}
		}()
	}
	time.Sleep(20 * time.Millisecond)
	close(release)
	wg.Wait()
	if calls != 1 {
		t.Fatalf("fetched %d times", calls)
	}
	// A failed fresh lookup falls back to the last answer only when asked.
	none := func(context.Context) string { return "" }
	if v := c.lookup(context.Background(), "k", none, true, true); v != "1.0.0" {
		t.Fatalf("stale %q", v)
	}
	if v := c.lookup(context.Background(), "k", none, true, false); v != "" {
		t.Fatalf("no stale %q", v)
	}
}

func TestDueForAuto(t *testing.T) {
	s := newService(Host{}, fakeSys{})
	now := time.Now()
	if s.dueForAuto("tool", "1.1.0", now) {
		t.Fatal("due on first sight")
	}
	if !s.dueForAuto("tool", "1.1.0", now.Add(soakTime+time.Minute)) {
		t.Fatal("not due after a day")
	}
	if s.dueForAuto("tool", "1.1.0", now.Add(soakTime+2*time.Minute)) {
		t.Fatal("retried before another day")
	}
	if !s.dueForAuto("tool", "1.1.0", now.Add(3*soakTime)) {
		t.Fatal("second try refused")
	}
	if s.dueForAuto("tool", "1.1.0", now.Add(5*soakTime)) {
		t.Fatal("third try allowed")
	}
	if s.dueForAuto("tool", "1.2.0", now.Add(5*soakTime)) {
		t.Fatal("new release due at once")
	}
}
