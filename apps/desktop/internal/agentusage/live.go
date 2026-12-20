package agentusage

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
)

// Live owns the usage and rate-limit snapshot shown in the title bar and the
// Usage window.
//
//   - The last snapshot is kept on disk, so both open on real numbers at
//     launch instead of a spinner.
//   - HTTP reads run concurrently and are pushed as each provider finishes;
//     providers that spawn a CLI (agy, muse, gh) take turns in their own lane
//     so they never hold back the fast ones.
//   - Refreshes come from a slow poll while the window is up, the end of an
//     agent's turn, a changed credentials file, focus after a while away, and
//     a provider being switched on or off.
//
// Nothing here runs on the typing or PTY path: every trigger only schedules
// work on its own goroutine.

const (
	liveWarmup          = 3 * time.Second
	livePollEvery       = 5 * time.Minute
	liveFocusStale      = 2 * time.Minute
	liveLimitsOnlyFor   = 10 * time.Minute
	liveFullScanEvery   = 15 * time.Minute
	liveTurnDebounce    = 15 * time.Second
	liveCredentialsPoll = 30 * time.Second
	livePersistDebounce = 2 * time.Second
	liveEmitCoalesce    = 60 * time.Millisecond
)

// slowLaneIDs spawn a CLI to answer, so they run one at a time.
var slowLaneIDs = map[string]bool{"agy": true, "antigravity": true, "muse": true, "copilot": true}

// coreIDs keep a report even with nothing recorded yet.
var coreIDs = map[string]bool{"claude": true, "codex": true, "agy": true, "antigravity": true}

// Snapshot is the live usage state pushed to the UI.
type Snapshot struct {
	Reports           []Report `json:"reports"`
	UpdatedAt         int64    `json:"updatedAt"` // unix ms; 0 before the first reading
	Syncing           bool     `json:"syncing"`
	SyncingAdapterIDs []string `json:"syncingAdapterIds"`
}

// RefreshOptions narrows a refresh.
type RefreshOptions struct {
	// AdapterID refreshes one provider; empty means every active one.
	AdapterID string `json:"adapterId,omitempty"`
	// LimitsOnly reads live limits without rescanning transcripts. Unset lets
	// the service decide from how recent the last full scan was.
	LimitsOnly *bool `json:"limitsOnly,omitempty"`
	// Fresh bypasses throttles and cached probes (a manual refresh).
	Fresh bool `json:"fresh,omitempty"`
}

// LiveHooks connects the service to the app.
type LiveHooks struct {
	// Adapters lists the agent providers the user has on and installed.
	Adapters func() []AdapterRef
	// Emit pushes a new snapshot to the UI.
	Emit func(Snapshot)
	// Visible reports whether the main window is up, for the slow poll.
	Visible func() bool
	// SnapshotPath is where the last snapshot is kept between launches.
	SnapshotPath string
}

type liveFlight struct {
	done chan struct{}
}

// Live is the background usage service. The zero value is not usable; call
// NewLive.
type Live struct {
	hooks LiveHooks

	mu        sync.Mutex
	reports   map[string]Report
	lastFull  map[string]time.Time
	updatedAt int64
	syncing   map[string]int
	inFlight  map[string]*liveFlight

	slowLane chan struct{}

	timerMu      sync.Mutex
	turnTimers   map[string]*time.Timer
	persistTimer *time.Timer
	emitTimer    *time.Timer

	credMu     sync.Mutex
	credMtimes map[string]int64

	startOnce sync.Once
	stopOnce  sync.Once
	stop      chan struct{}
}

// NewLive builds the service; Start begins its background work.
func NewLive(hooks LiveHooks) *Live {
	return &Live{
		hooks:      hooks,
		reports:    map[string]Report{},
		lastFull:   map[string]time.Time{},
		syncing:    map[string]int{},
		inFlight:   map[string]*liveFlight{},
		slowLane:   make(chan struct{}, 1),
		turnTimers: map[string]*time.Timer{},
		credMtimes: map[string]int64{},
		stop:       make(chan struct{}),
	}
}

// Start loads the last snapshot and begins polling.
func (l *Live) Start() {
	if l == nil {
		return
	}
	l.startOnce.Do(func() {
		l.loadSnapshot()
		l.seedCredentials()
		go l.loop()
	})
}

// Stop ends polling and writes any pending snapshot.
func (l *Live) Stop() {
	if l == nil {
		return
	}
	l.stopOnce.Do(func() {
		close(l.stop)
		l.timerMu.Lock()
		for _, t := range l.turnTimers {
			t.Stop()
		}
		l.turnTimers = map[string]*time.Timer{}
		pending := l.persistTimer != nil && l.persistTimer.Stop()
		l.persistTimer = nil
		if l.emitTimer != nil {
			l.emitTimer.Stop()
			l.emitTimer = nil
		}
		l.timerMu.Unlock()
		if pending {
			l.writeSnapshot()
		}
	})
}

func (l *Live) stopped() bool {
	select {
	case <-l.stop:
		return true
	default:
		return false
	}
}

func (l *Live) loop() {
	warm := time.NewTimer(liveWarmup)
	poll := time.NewTicker(livePollEvery)
	creds := time.NewTicker(liveCredentialsPoll)
	defer warm.Stop()
	defer poll.Stop()
	defer creds.Stop()
	full := false
	for {
		select {
		case <-l.stop:
			return
		case <-warm.C:
			go l.Refresh(RefreshOptions{LimitsOnly: &full})
		case <-poll.C:
			if l.hooks.Visible == nil || l.hooks.Visible() {
				go l.Refresh(RefreshOptions{})
			}
		case <-creds.C:
			l.pollCredentials()
		}
	}
}

// State is the current snapshot.
func (l *Live) State() Snapshot {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.stateLocked()
}

func (l *Live) stateLocked() Snapshot {
	reports := make([]Report, 0, len(l.reports))
	for _, r := range l.reports {
		reports = append(reports, r)
	}
	SortReports(reports)
	ids := make([]string, 0, len(l.syncing))
	for id := range l.syncing {
		ids = append(ids, id)
	}
	sort.Strings(ids)
	return Snapshot{
		Reports:           reports,
		UpdatedAt:         l.updatedAt,
		Syncing:           len(ids) > 0,
		SyncingAdapterIDs: ids,
	}
}

// Reports returns the snapshot's reports, reading them first when there are
// none yet.
func (l *Live) Reports() []Report {
	l.mu.Lock()
	empty := len(l.reports) == 0
	l.mu.Unlock()
	if empty {
		full := false
		return l.Refresh(RefreshOptions{LimitsOnly: &full}).Reports
	}
	return l.State().Reports
}

// OnFocus refreshes when the last reading is getting old.
func (l *Live) OnFocus() {
	if l == nil || l.stopped() {
		return
	}
	l.mu.Lock()
	stale := l.updatedAt == 0 || time.Since(time.UnixMilli(l.updatedAt)) >= liveFocusStale
	l.mu.Unlock()
	if stale {
		go l.Refresh(RefreshOptions{})
	}
}

// OnTurnEnd refreshes an agent's usage shortly after its turn ends, once per
// burst of turns.
func (l *Live) OnTurnEnd(adapterID string) {
	adapterID = strings.TrimSpace(adapterID)
	if l == nil || adapterID == "" || adapterID == "plain" || l.stopped() {
		return
	}
	l.timerMu.Lock()
	defer l.timerMu.Unlock()
	if t, ok := l.turnTimers[adapterID]; ok {
		t.Stop()
	}
	l.turnTimers[adapterID] = time.AfterFunc(liveTurnDebounce, func() {
		l.timerMu.Lock()
		delete(l.turnTimers, adapterID)
		l.timerMu.Unlock()
		if l.stopped() {
			return
		}
		full := false
		l.Refresh(RefreshOptions{AdapterID: adapterID, LimitsOnly: &full})
	})
}

// Kick drops providers that were switched off and reads any newly on.
func (l *Live) Kick() {
	if l == nil || l.stopped() {
		return
	}
	go func() {
		active := l.activeRefs()
		l.prune(active)
		l.mu.Lock()
		var fresh []AdapterRef
		for _, ref := range active {
			if _, ok := l.reports[ref.ID]; !ok {
				fresh = append(fresh, ref)
			}
		}
		l.mu.Unlock()
		full := false
		var wg sync.WaitGroup
		for _, ref := range fresh {
			wg.Add(1)
			go func(id string) {
				defer wg.Done()
				l.Refresh(RefreshOptions{AdapterID: id, LimitsOnly: &full})
			}(ref.ID)
		}
		wg.Wait()
	}()
}

// Refresh reads the targeted providers and returns the snapshot after.
func (l *Live) Refresh(opts RefreshOptions) Snapshot {
	if l == nil {
		return Snapshot{}
	}
	active := l.activeRefs()
	l.prune(active)
	var targets []AdapterRef
	for _, ref := range active {
		if opts.AdapterID == "" || ref.ID == opts.AdapterID {
			targets = append(targets, ref)
		}
	}
	var wg sync.WaitGroup
	for _, ref := range targets {
		wg.Add(1)
		go func(ref AdapterRef) {
			defer wg.Done()
			if slowLaneIDs[ref.ID] {
				select {
				case l.slowLane <- struct{}{}:
				case <-l.stop:
					return
				}
				defer func() { <-l.slowLane }()
			}
			l.sync(ref, opts)
		}(ref)
	}
	wg.Wait()
	return l.State()
}

// activeRefs is the providers that are on, installed and have a reader.
func (l *Live) activeRefs() []AdapterRef {
	if l.hooks.Adapters == nil {
		return nil
	}
	var out []AdapterRef
	for _, ref := range l.hooks.Adapters() {
		id := strings.ToLower(strings.TrimSpace(ref.ID))
		if id == "" || id == "plain" {
			continue
		}
		if _, ok := Lookup(id); !ok {
			continue
		}
		ref.ID = id
		out = append(out, ref)
	}
	return out
}

func (l *Live) prune(active []AdapterRef) {
	keep := make(map[string]bool, len(active))
	for _, ref := range active {
		keep[ref.ID] = true
	}
	l.mu.Lock()
	dropped := false
	for id := range l.reports {
		if !keep[id] {
			delete(l.reports, id)
			delete(l.lastFull, id)
			dropped = true
		}
	}
	l.mu.Unlock()
	if dropped {
		l.schedulePersist()
		l.scheduleEmit()
	}
}

// sync shares an in-flight read of the same provider unless this one is
// fresh, in which case it reads again.
func (l *Live) sync(ref AdapterRef, opts RefreshOptions) {
	l.mu.Lock()
	if f, ok := l.inFlight[ref.ID]; ok && !opts.Fresh {
		l.mu.Unlock()
		<-f.done
		return
	}
	f := &liveFlight{done: make(chan struct{})}
	l.inFlight[ref.ID] = f
	l.syncing[ref.ID]++
	l.mu.Unlock()
	l.scheduleEmit()

	defer func() {
		l.mu.Lock()
		if l.inFlight[ref.ID] == f {
			delete(l.inFlight, ref.ID)
		}
		if l.syncing[ref.ID] <= 1 {
			delete(l.syncing, ref.ID)
		} else {
			l.syncing[ref.ID]--
		}
		l.mu.Unlock()
		close(f.done)
		l.scheduleEmit()
	}()
	defer func() { _ = recover() }() // a provider's bad data never takes the app down

	l.perform(ref, opts)
}

func (l *Live) limitsOnly(id string, opts RefreshOptions) bool {
	if !HasLimitsReader(id) {
		return false
	}
	l.mu.Lock()
	_, has := l.reports[id]
	last := l.lastFull[id]
	l.mu.Unlock()
	if !has {
		return false
	}
	if opts.LimitsOnly != nil {
		return *opts.LimitsOnly
	}
	if opts.Fresh || last.IsZero() {
		return false
	}
	age := time.Since(last)
	return age < liveFullScanEvery && age < liveLimitsOnlyFor
}

func hasContent(r Report) bool {
	return coreIDs[r.AdapterID] || r.Totals.TotalTokens > 0 || (r.Limits != nil && len(r.Limits.Windows) > 0)
}

func (l *Live) perform(ref AdapterRef, opts RefreshOptions) {
	ref.Fresh = opts.Fresh
	now := time.Now()

	if l.limitsOnly(ref.ID, opts) {
		next, _ := ReadLimits(ref)
		l.mu.Lock()
		if existing, ok := l.reports[ref.ID]; ok {
			// Background ticks keep the last limits through a blip; a manual
			// or credentials-triggered read takes the answer as it is.
			if next == nil && !opts.Fresh {
				next = existing.Limits
			}
			existing.Name = ref.Name
			existing.Limits = next
			existing.FetchedAt = now.UnixMilli()
			l.reports[ref.ID] = existing
			l.updatedAt = now.UnixMilli()
			l.mu.Unlock()
			l.schedulePersist()
			return
		}
		l.mu.Unlock()
	}

	r := BuildReport(ref)
	l.mu.Lock()
	defer func() {
		l.mu.Unlock()
		l.schedulePersist()
	}()
	if r.Limits == nil && !opts.Fresh {
		if prev, ok := l.reports[ref.ID]; ok {
			r.Limits = prev.Limits
		}
	}
	if !hasContent(r) {
		if _, ok := l.reports[ref.ID]; ok {
			delete(l.reports, ref.ID)
			l.updatedAt = now.UnixMilli()
		}
		return
	}
	r.FetchedAt = now.UnixMilli()
	l.lastFull[ref.ID] = now
	l.reports[ref.ID] = r
	l.updatedAt = now.UnixMilli()
}

// scheduleEmit coalesces bursts (a refresh starting and finishing several
// providers) into one push.
func (l *Live) scheduleEmit() {
	if l.hooks.Emit == nil || l.stopped() {
		return
	}
	l.timerMu.Lock()
	defer l.timerMu.Unlock()
	if l.emitTimer != nil {
		return
	}
	l.emitTimer = time.AfterFunc(liveEmitCoalesce, func() {
		l.timerMu.Lock()
		l.emitTimer = nil
		l.timerMu.Unlock()
		if l.stopped() {
			return
		}
		l.hooks.Emit(l.State())
	})
}

// ── Credentials ─────────────────────────────────────────────────────────────

type credentialTarget struct {
	path string
	ids  []string
}

func credentialTargets() []credentialTarget {
	return []credentialTarget{
		{ClaudeCredentialsPath(), []string{"claude"}},
		{CodexAuthPath(), []string{"codex"}},
		{cursorAuthPath(), []string{"cursor"}},
		{GeminiCredentialsPath(), []string{"gemini"}},
		{GrokAuthPath(), []string{"grok"}},
		{OpenCodeAuthPath(), []string{"opencode", "opencode2"}},
		{CopilotConfigPath(), []string{"copilot"}},
	}
}

func mtimeOf(path string) int64 {
	if path == "" {
		return 0
	}
	st, err := os.Stat(path)
	if err != nil {
		return 0
	}
	return st.ModTime().UnixNano()
}

func (l *Live) seedCredentials() {
	l.credMu.Lock()
	defer l.credMu.Unlock()
	for _, t := range credentialTargets() {
		l.credMtimes[t.path] = mtimeOf(t.path)
	}
}

// pollCredentials re-reads a provider's limits as soon as its login changes
// (signing in, switching accounts, a refreshed token).
func (l *Live) pollCredentials() {
	var changed []string
	l.credMu.Lock()
	for _, t := range credentialTargets() {
		next := mtimeOf(t.path)
		if next == l.credMtimes[t.path] {
			continue
		}
		l.credMtimes[t.path] = next
		changed = append(changed, t.ids...)
	}
	l.credMu.Unlock()
	only := true
	for _, id := range changed {
		go l.Refresh(RefreshOptions{AdapterID: id, LimitsOnly: &only, Fresh: true})
	}
}

// ── Persistence ─────────────────────────────────────────────────────────────

type persistedSnapshot struct {
	Reports   []Report `json:"reports"`
	UpdatedAt int64    `json:"updatedAt"`
}

func (l *Live) loadSnapshot() {
	if l.hooks.SnapshotPath == "" {
		return
	}
	var snap persistedSnapshot
	if !readJSONFile(l.hooks.SnapshotPath, &snap) {
		return
	}
	l.mu.Lock()
	defer l.mu.Unlock()
	for _, r := range snap.Reports {
		if strings.TrimSpace(r.AdapterID) == "" {
			continue
		}
		if r.ByModel == nil {
			r.ByModel = []ModelStat{}
		}
		if r.Daily == nil {
			r.Daily = []DayStat{}
		}
		l.reports[r.AdapterID] = r
	}
	l.updatedAt = snap.UpdatedAt
}

func (l *Live) schedulePersist() {
	l.scheduleEmit()
	if l.hooks.SnapshotPath == "" || l.stopped() {
		return
	}
	l.timerMu.Lock()
	defer l.timerMu.Unlock()
	if l.persistTimer != nil {
		l.persistTimer.Stop()
	}
	l.persistTimer = time.AfterFunc(livePersistDebounce, func() {
		l.timerMu.Lock()
		l.persistTimer = nil
		l.timerMu.Unlock()
		l.writeSnapshot()
	})
}

// writeSnapshot is atomic (tmp + rename); a failure only loses the warm start.
func (l *Live) writeSnapshot() {
	path := l.hooks.SnapshotPath
	if path == "" {
		return
	}
	state := l.State()
	data, err := json.Marshal(persistedSnapshot{Reports: state.Reports, UpdatedAt: state.UpdatedAt})
	if err != nil {
		return
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return
	}
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, data, 0o600); err != nil {
		return
	}
	_ = os.Rename(tmp, path)
}
