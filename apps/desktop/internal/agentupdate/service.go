package agentupdate

import (
	"context"
	"errors"
	"sync"
	"time"

	"qterm/internal/agentcli/core"
	"qterm/internal/update"
)

// Provider statuses.
const (
	StatusUpToDate        = "up-to-date"
	StatusUpdateAvailable = "update-available"
	StatusRequiredUpdate  = "required-update"
	StatusNotInstalled    = "not-installed"
	StatusUnknown         = "unknown"
)

// Update run statuses.
const (
	RunIdle      = "idle"
	RunQueued    = "queued"
	RunRunning   = "running"
	RunSucceeded = "succeeded"
	RunUnchanged = "unchanged"
	RunFailed    = "failed"
)

const (
	firstCheckDelay = 15 * time.Second
	checkInterval   = 2 * time.Hour
	autoFirstDelay  = 5 * time.Minute
	autoInterval    = 30 * time.Minute
	// A release is installed in the background only after it has been out a
	// day, so a pulled or broken one is skipped.
	soakTime        = 24 * time.Hour
	maxAutoAttempts = 2
	versionTimeout  = 15 * time.Second
	// busyRetry is how often an update held off by a working agent looks again.
	busyRetry = time.Minute
	// startWait is the longest a starting session waits for its agent's update.
	startWait = 2 * time.Minute
)

var (
	errUnknownProvider = errors.New("unknown agent")
	errNoChannel       = errors.New("this agent has no release channel to pick")
)

// Run is the latest update attempt for one provider.
type Run struct {
	Status     string `json:"status"`
	StartedAt  int64  `json:"startedAt,omitempty"`
	FinishedAt int64  `json:"finishedAt,omitempty"`
	Message    string `json:"message,omitempty"`
	Output     string `json:"output,omitempty"`
	// AfterAppUpdate: it finishes an app update, and the window says so.
	AfterAppUpdate bool `json:"afterAppUpdate,omitempty"`
}

// runOptions say why an update runs.
type runOptions struct {
	// unattended: the user didn't ask for this one, so it stays on the
	// installed package.
	unattended bool
	// afterAppUpdate: it finishes an app update.
	afterAppUpdate bool
}

// Snapshot is one agent CLI's version and update state.
type Snapshot struct {
	AdapterID      string `json:"adapterId"`
	DisplayName    string `json:"displayName"`
	Enabled        bool   `json:"enabled"`
	Installed      bool   `json:"installed"`
	BinaryPath     string `json:"binaryPath,omitempty"`
	RealPath       string `json:"realPath,omitempty"`
	InstallMethod  string `json:"installMethod"`
	CurrentVersion string `json:"currentVersion,omitempty"`
	LatestVersion  string `json:"latestVersion,omitempty"`
	MinVersion     string `json:"minVersion,omitempty"`
	Status         string `json:"status"`
	CanAutoUpdate  bool   `json:"canAutoUpdate"`
	UpdateCommand  string `json:"updateCommand,omitempty"`
	InstallCommand string `json:"installCommand,omitempty"`
	ReleaseChannel string `json:"releaseChannel,omitempty"`
	// ChannelSwitch is set when the update replaces the installed package with
	// the one for the chosen release channel.
	ChannelSwitch *ChannelSwitch `json:"channelSwitch,omitempty"`
	CheckedAt     int64          `json:"checkedAt,omitempty"`
	Checking      bool           `json:"checking"`
	Run           Run            `json:"run"`
}

// ChannelSwitch is a move to another channel's package.
type ChannelSwitch struct {
	// InstalledLatest is the newer version the installed package itself
	// offers; "" when it has none.
	InstalledLatest string `json:"installedLatest,omitempty"`
}

// Behind reports whether a newer version is waiting.
func (s Snapshot) Behind() bool {
	return s.Status == StatusUpdateAvailable || s.Status == StatusRequiredUpdate
}

// unattended is the version the app may install without being asked for that
// one, in the background or along with its own update; "" when there is none.
// Moving to another package never is: until the user clicks Update, only a
// newer version of the package they have counts.
func (s Snapshot) unattended() string {
	switch {
	case !s.Enabled || !s.Installed || !s.CanAutoUpdate:
		return ""
	case s.ChannelSwitch != nil:
		return s.ChannelSwitch.InstalledLatest
	case s.Behind():
		return s.LatestVersion
	}
	return ""
}

// Host is what the service needs from the app.
type Host struct {
	// Adapters lists the agent adapters, in display order (no plain shell).
	Adapters func() []core.Adapter
	Enabled  func(id string) bool
	// ChecksOn and AutoOn are the user's settings.
	ChecksOn func() bool
	AutoOn   func() bool
	// Working reports whether any agent is mid-turn.
	Working func() bool
	Emit    func([]Snapshot)
}

// deriveStatus compares what's installed with the floor and the newest.
func deriveStatus(installed bool, current, latest, min string) string {
	switch {
	case !installed:
		return StatusNotInstalled
	case current == "":
		return StatusUnknown
	case min != "" && update.Compare(current, min) < 0:
		return StatusRequiredUpdate
	case latest != "" && update.Compare(current, latest) < 0:
		return StatusUpdateAvailable
	case latest != "":
		return StatusUpToDate
	}
	return StatusUnknown
}

type call struct {
	done chan struct{}
}

type seenRelease struct {
	version   string
	installAt time.Time
	attempts  int
}

// Service owns every provider's update state.
type Service struct {
	host   Host
	sys    system
	latest *latestCache
	locks  *keyedLock

	mu      sync.Mutex
	snaps   map[string]Snapshot
	checks  map[string]*call
	updates map[string]*call
	seen    map[string]*seenRelease

	stop     chan struct{}
	stopOnce sync.Once
}

// New returns a service for host. Start begins its schedule.
func New(host Host) *Service {
	return newService(host, osSystem{})
}

func newService(host Host, sys system) *Service {
	return &Service{
		host: host, sys: sys,
		latest:  newLatestCache(),
		locks:   newKeyedLock(),
		snaps:   map[string]Snapshot{},
		checks:  map[string]*call{},
		updates: map[string]*call{},
		seen:    map[string]*seenRelease{},
		stop:    make(chan struct{}),
	}
}

// Start checks every few hours and, when the user opted in, updates in the
// background. afterAppUpdate also runs pending updates shortly after launch.
func (s *Service) Start(afterAppUpdate bool) {
	go s.loop(firstCheckDelay, checkInterval, func() {
		if s.host.ChecksOn() {
			s.Check("", false)
		}
	})
	go s.loop(autoFirstDelay, autoInterval, s.autoSweep)
	if afterAppUpdate {
		go s.finishAppUpdate(firstCheckDelay, busyRetry)
	}
}

// finishAppUpdate updates the agents an app update left for this launch: it
// never waits for them itself. Once no agent is mid-turn, as its files would
// be replaced under it.
func (s *Service) finishAppUpdate(first, retry time.Duration) {
	for wait := first; ; wait = retry {
		if !s.sleep(wait) || !s.host.ChecksOn() {
			return
		}
		if !s.host.Working() {
			break
		}
	}
	s.Check("", false)
	s.updateAll(runOptions{unattended: true, afterAppUpdate: true})
}

// Stop ends the schedule.
func (s *Service) Stop() {
	s.stopOnce.Do(func() { close(s.stop) })
}

func (s *Service) sleep(d time.Duration) bool {
	t := time.NewTimer(d)
	defer t.Stop()
	select {
	case <-t.C:
		return true
	case <-s.stop:
		return false
	}
}

func (s *Service) loop(first, every time.Duration, fn func()) {
	if !s.sleep(first) {
		return
	}
	for {
		fn()
		if !s.sleep(every) {
			return
		}
	}
}

// State returns every provider's snapshot, in adapter order.
func (s *Service) State() []Snapshot {
	s.seed()
	return s.ordered()
}

// Kick re-reads enabled flags and checks, after a settings change.
func (s *Service) Kick() {
	s.seed()
	s.emit()
	if s.host.ChecksOn() {
		go s.Check("", false)
	}
}

func (s *Service) seed() {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, a := range s.host.Adapters() {
		snap, ok := s.snaps[a.ID()]
		if !ok {
			m, _ := core.MaintenanceFor(a)
			snap = Snapshot{
				AdapterID: a.ID(), DisplayName: a.Name(),
				InstallMethod: MethodMissing, Status: StatusUnknown,
				MinVersion: m.MinVersion, InstallCommand: core.CLIInstallCommand(a),
				Run: Run{Status: RunIdle},
			}
		}
		snap.Enabled = s.host.Enabled(a.ID())
		s.snaps[a.ID()] = snap
	}
}

func (s *Service) ordered() []Snapshot {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.orderedLocked()
}

func (s *Service) orderedLocked() []Snapshot {
	out := []Snapshot{}
	for _, a := range s.host.Adapters() {
		if snap, ok := s.snaps[a.ID()]; ok {
			out = append(out, snap)
		}
	}
	return out
}

func (s *Service) snapshot(id string) Snapshot {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.snaps[id]
}

func (s *Service) patch(id string, fn func(*Snapshot)) {
	s.mu.Lock()
	snap, ok := s.snaps[id]
	if ok {
		fn(&snap)
		s.snaps[id] = snap
	}
	s.mu.Unlock()
	if ok {
		s.emit()
	}
}

func (s *Service) emit() {
	if s.host.Emit != nil {
		s.host.Emit(s.ordered())
	}
}

func (s *Service) adapter(id string) (core.Adapter, bool) {
	for _, a := range s.host.Adapters() {
		if a.ID() == id {
			return a, true
		}
	}
	return nil, false
}

// Check looks at one provider (id) or all ("") and returns every snapshot.
// fresh, for an explicit click, drops cached newest versions and refreshes
// package-manager metadata such as `brew update`.
func (s *Service) Check(id string, fresh bool) []Snapshot {
	s.seed()
	targets := s.host.Adapters()
	if id != "" {
		a, ok := s.adapter(id)
		if !ok {
			return s.ordered()
		}
		targets = []core.Adapter{a}
	} else if fresh {
		s.latest.invalidateAll()
	}
	refreshed := &sync.Map{}
	var wg sync.WaitGroup
	for _, a := range targets {
		wg.Add(1)
		go func(a core.Adapter) {
			defer wg.Done()
			s.checkAdapter(a, fresh, !fresh, refreshed)
		}(a)
	}
	wg.Wait()
	return s.ordered()
}

// checkAdapter shares a check already running, unless this one is fresh.
func (s *Service) checkAdapter(a core.Adapter, fresh, stale bool, refreshed *sync.Map) {
	s.mu.Lock()
	if c, ok := s.checks[a.ID()]; ok && !fresh {
		s.mu.Unlock()
		<-c.done
		return
	}
	c := &call{done: make(chan struct{})}
	s.checks[a.ID()] = c
	s.mu.Unlock()
	defer func() {
		s.mu.Lock()
		if s.checks[a.ID()] == c {
			delete(s.checks, a.ID())
		}
		s.mu.Unlock()
		close(c.done)
	}()
	s.performCheck(a, fresh, stale, refreshed)
}

func (s *Service) performCheck(a core.Adapter, fresh, stale bool, refreshed *sync.Map) {
	id := a.ID()
	s.patch(id, func(p *Snapshot) { p.Checking = true })
	ctx := context.Background()
	now := time.Now().UnixMilli()
	install := core.CLIInstallCommand(a)

	m, ok := core.MaintenanceFor(a)
	if !ok {
		_, installed := a.Available()
		s.patch(id, func(p *Snapshot) {
			*p = Snapshot{
				AdapterID: id, DisplayName: a.Name(), Enabled: p.Enabled, Installed: installed,
				InstallMethod: MethodManual, Status: StatusUnknown, InstallCommand: install,
				CheckedAt: now, Run: p.Run,
			}
			if !installed {
				p.InstallMethod, p.Status = MethodMissing, StatusNotInstalled
			}
		})
		return
	}

	res := resolver{sys: s.sys}.resolve(ctx, id, m)
	if !res.Installed {
		s.patch(id, func(p *Snapshot) {
			*p = Snapshot{
				AdapterID: id, DisplayName: a.Name(), Enabled: p.Enabled,
				InstallMethod: MethodMissing, Status: StatusNotInstalled, MinVersion: m.MinVersion,
				InstallCommand: install, CheckedAt: now, Run: p.Run,
			}
		})
		return
	}
	if fresh && res.Refresh != nil {
		if _, done := refreshed.LoadOrStore(res.RefreshKey, true); !done {
			res.Refresh(ctx)
		}
	}

	channel := ""
	followsChannel := res.Method == MethodNative || (res.Method == MethodHomebrewCask && len(m.Casks) > 0)
	if followsChannel && m.Channel != nil && m.Channel.Get != nil {
		channel = m.Channel.Get()
	}
	current := s.readVersion(ctx, res.BinaryPath, m)
	chosen := s.choose(ctx, res, current, fresh, stale)
	latest := chosen.latest

	sp := pinPnpm(chosen.Spec, m.NpmPackage, latest)
	command := res.ManualCommand
	if sp != nil {
		command = sp.Command
	}
	s.patch(id, func(p *Snapshot) {
		*p = Snapshot{
			AdapterID: id, DisplayName: a.Name(), Enabled: p.Enabled, Installed: true,
			BinaryPath: res.BinaryPath, RealPath: res.RealPath, InstallMethod: res.Method,
			CurrentVersion: current, LatestVersion: latest, MinVersion: m.MinVersion,
			Status:        deriveStatus(true, current, latest, m.MinVersion),
			CanAutoUpdate: sp != nil, UpdateCommand: command, InstallCommand: install,
			ReleaseChannel: channel, ChannelSwitch: chosen.move, CheckedAt: now, Run: p.Run,
		}
	})
}

// chosenUpdate is the update to offer, and the version it brings.
type chosenUpdate struct {
	source
	latest string
	move   *ChannelSwitch
}

// choose picks the installed package's own update, or a move to the package
// for the chosen release channel while that one is ahead of it.
func (s *Service) choose(ctx context.Context, res resolved, current string, fresh, stale bool) chosenUpdate {
	look := func(src source) string {
		if src.LatestKey == "" {
			return ""
		}
		return s.latest.lookup(ctx, src.LatestKey, src.Latest, fresh, stale)
	}
	own := chosenUpdate{source: source{Spec: res.Spec, LatestKey: res.LatestKey, Latest: res.Latest}}
	var other string
	var wg sync.WaitGroup
	if res.Switch != nil {
		wg.Add(1)
		go func() {
			defer wg.Done()
			other = look(*res.Switch)
		}()
	}
	own.latest = look(own.source)
	wg.Wait()
	if other == "" || current == "" || update.Compare(other, own.latest) <= 0 || update.Compare(other, current) <= 0 {
		return own
	}
	move := &ChannelSwitch{}
	if update.Compare(own.latest, current) > 0 {
		move.InstalledLatest = own.latest
	}
	return chosenUpdate{source: *res.Switch, latest: other, move: move}
}

func (s *Service) readVersion(ctx context.Context, bin string, m core.Maintenance) string {
	res := s.sys.Probe(ctx, bin, []string{"--version"}, probeOpts{Env: m.Env, Timeout: versionTimeout})
	if !res.OK {
		return ""
	}
	return core.ParseCLIVersion(res.Stdout)
}

// Update runs one provider's update and returns its snapshot when done. A
// second call while one runs waits for it.
func (s *Service) Update(id string) Snapshot { return s.update(id, runOptions{}) }

func (s *Service) update(id string, opts runOptions) Snapshot {
	s.seed()
	s.mu.Lock()
	if c, ok := s.updates[id]; ok {
		s.mu.Unlock()
		<-c.done
		return s.snapshot(id)
	}
	c := &call{done: make(chan struct{})}
	s.updates[id] = c
	s.mu.Unlock()
	defer func() {
		s.mu.Lock()
		delete(s.updates, id)
		s.mu.Unlock()
		close(c.done)
	}()
	s.performUpdate(id, opts)
	return s.snapshot(id)
}

func (s *Service) performUpdate(id string, opts runOptions) {
	setRun := func(run Run) {
		run.AfterAppUpdate = opts.afterAppUpdate
		s.patch(id, func(p *Snapshot) { p.Run = run })
	}
	a, ok := s.adapter(id)
	if !ok {
		return
	}
	m, ok := core.MaintenanceFor(a)
	ctx := context.Background()
	r := resolver{sys: s.sys}
	var first resolved
	if ok {
		first = r.resolve(ctx, id, m)
	}
	if !ok || first.Spec == nil {
		setRun(Run{Status: RunFailed, FinishedAt: time.Now().UnixMilli(), Message: "This install is updated by hand."})
		return
	}
	if s.locks.busy(first.Spec.Lock) {
		setRun(Run{Status: RunQueued, Message: "Waiting for another update to finish…"})
	} else {
		setRun(Run{Status: RunRunning, StartedAt: time.Now().UnixMilli(), Message: "Preparing update…"})
	}

	s.locks.do(first.Spec.Lock, func() {
		started := time.Now().UnixMilli()
		running := func(msg string) { setRun(Run{Status: RunRunning, StartedAt: started, Message: msg}) }
		running("Checking installation…")

		// The binary may have moved while this waited its turn.
		res := r.resolve(ctx, id, m)
		if !res.Installed || res.Spec == nil {
			setRun(Run{Status: RunFailed, StartedAt: started, FinishedAt: time.Now().UnixMilli(),
				Message: "The install changed before the update started. Check again and retry."})
			return
		}
		before := s.readVersion(ctx, res.BinaryPath, m)
		if opts.unattended {
			res.Switch = nil
		}
		chosen := s.choose(ctx, res, before, true, false)
		sp := pinPnpm(chosen.Spec, m.NpmPackage, chosen.latest)
		running("Running " + sp.Command + "…")

		out := runUpdate(ctx, sp, running)
		finished := time.Now().UnixMilli()
		if !out.OK {
			if sp.Replaces != "" {
				// It may have changed what is installed all the same.
				s.checkAdapter(a, true, true, &sync.Map{})
			}
			setRun(Run{Status: RunFailed, StartedAt: started, FinishedAt: finished, Message: out.Error, Output: out.Output})
			return
		}
		if chosen.LatestKey != "" {
			s.latest.invalidate(chosen.LatestKey)
		}
		if ad, ok := s.adapter(id); ok {
			s.checkAdapter(ad, true, false, &sync.Map{})
		}
		snap := s.snapshot(id)
		after := snap.CurrentVersion
		run := Run{Status: RunSucceeded, StartedAt: started, FinishedAt: finished, Output: out.Output}
		switch {
		case before != "" && after != "" && before == after && snap.Status == StatusUpToDate:
			run.Message = "Already up to date (v" + after + ")."
		case before != "" && after != "" && before == after:
			run.Status = RunUnchanged
			run.Message = "Still on v" + after + ". The package manager may not have the new release yet."
		case after != "":
			run.Message = "Updated to v" + after + ". Open sessions use it when they next start."
		default:
			run.Message = "Updated. Open sessions use it when they next start."
		}
		setRun(run)
	})
}

// updatable is every provider with an update the app can run; unattended ones
// only when nobody asked.
func (s *Service) updatable(unattended bool) []Snapshot {
	out := []Snapshot{}
	for _, snap := range s.State() {
		asked := snap.Enabled && snap.Installed && snap.CanAutoUpdate && snap.Behind()
		if (unattended && snap.unattended() != "") || (!unattended && asked) {
			out = append(out, snap)
		}
	}
	return out
}

// HasUpdatable reports whether any provider has an update that can run along
// with the app's own.
func (s *Service) HasUpdatable() bool {
	return s.host.ChecksOn() && len(s.updatable(true)) > 0
}

// UpdateAll updates every enabled provider that is behind, side by side.
func (s *Service) UpdateAll() []Snapshot { return s.updateAll(runOptions{}) }

func (s *Service) updateAll(opts runOptions) []Snapshot {
	var wg sync.WaitGroup
	for _, snap := range s.updatable(opts.unattended) {
		wg.Add(1)
		go func(id string) {
			defer wg.Done()
			s.update(id, opts)
		}(snap.AdapterID)
	}
	wg.Wait()
	return s.ordered()
}

// WaitForUpdates waits up to timeout for running updates, so quitting
// doesn't cut one off mid-write. It reports whether they all finished.
func (s *Service) WaitForUpdates(timeout time.Duration) bool {
	deadline := time.Now().Add(timeout)
	for {
		s.mu.Lock()
		var c *call
		for _, u := range s.updates {
			c = u
			break
		}
		s.mu.Unlock()
		if c == nil {
			return true
		}
		left := time.Until(deadline)
		if left <= 0 {
			return false
		}
		select {
		case <-c.done:
		case <-time.After(left):
			return false
		}
	}
}

// WaitUntilUsable waits while an update has this agent's CLI out of action,
// for whatever is about to start it: package managers take the old one away
// before the new one is in place. A CLI that updates itself puts the new
// version beside the old and switches over. Not for ever, since an update has
// no time limit of its own. onWait, when set, hears that there is a wait.
func (s *Service) WaitUntilUsable(id string, onWait func()) {
	s.mu.Lock()
	snap, c := s.snaps[id], s.updates[id]
	s.mu.Unlock()
	if c == nil || snap.Run.Status != RunRunning || snap.InstallMethod == MethodNative {
		return
	}
	if onWait != nil {
		onWait()
	}
	late := time.NewTimer(startWait)
	defer late.Stop()
	select {
	case <-c.done:
	case <-late.C:
	case <-s.stop:
	}
}

// SetChannel changes a provider's release channel and checks it again.
func (s *Service) SetChannel(id, channel string) (Snapshot, error) {
	a, ok := s.adapter(id)
	if !ok {
		return Snapshot{}, errUnknownProvider
	}
	m, ok := core.MaintenanceFor(a)
	if !ok || m.Channel == nil || m.Channel.Set == nil {
		return Snapshot{}, errNoChannel
	}
	if err := m.Channel.Set(channel); err != nil {
		return Snapshot{}, err
	}
	s.Check(id, true)
	return s.snapshot(id), nil
}

// autoSweep updates in the background when the user opted in: only while no
// agent works, a day after a release is first seen, at most twice per
// release, and never where the CLI's own switch says not to.
func (s *Service) autoSweep() {
	if !s.host.ChecksOn() || !s.host.AutoOn() || s.host.Working() {
		return
	}
	snaps := s.Check("", false)
	now := time.Now()
	for _, snap := range snaps {
		if !s.host.AutoOn() || s.host.Working() {
			return
		}
		version := snap.unattended()
		if version == "" {
			continue
		}
		if a, ok := s.adapter(snap.AdapterID); ok {
			if m, ok := core.MaintenanceFor(a); ok && m.AutoUpdateOff != nil && m.AutoUpdateOff() {
				continue
			}
		}
		if !s.dueForAuto(snap.AdapterID, version, now) {
			continue
		}
		s.update(snap.AdapterID, runOptions{unattended: true})
	}
}

// dueForAuto records a release the first time it's seen and reports whether
// its soak time has passed and tries remain; a yes uses up one try.
func (s *Service) dueForAuto(id, version string, now time.Time) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	seen := s.seen[id]
	if seen == nil || seen.version != version {
		seen = &seenRelease{version: version, installAt: now.Add(soakTime)}
		s.seen[id] = seen
	}
	if now.Before(seen.installAt) || seen.attempts >= maxAutoAttempts {
		return false
	}
	seen.attempts++
	seen.installAt = now.Add(soakTime)
	return true
}
