package agentusage

import (
	"context"
	"encoding/json"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"sync"
	"time"
)

const (
	warmupAfter   = 3 * time.Second
	refreshEvery  = 5 * time.Minute
	focusStale    = 2 * time.Minute
	scanEvery     = 10 * time.Minute // how old token totals may get between turns
	turnSettle    = 15 * time.Second // a turn's records are written after it ends
	watchLogins   = 30 * time.Second
	saveAfter     = 2 * time.Second
	refreshWithin = time.Minute
	askEvery      = time.Minute // how often a provider is asked unprompted
	emitAfter     = 60 * time.Millisecond
)

// Snapshot is the last reading of every agent, and which are being read.
type Snapshot struct {
	Reports []Report `json:"reports"`
	// Accounts are the further accounts of agents signed in to several.
	Accounts   []AccountLimits `json:"accounts,omitempty"`
	UpdatedAt  int64           `json:"updatedAt,omitempty"` // unix milliseconds
	Syncing    bool            `json:"syncing"`
	SyncingIDs []string        `json:"syncingAdapterIds"`
}

// Host is what the service needs from the app.
type Host struct {
	// Agents are the ones in use: installed and switched on.
	Agents func() []AdapterRef
	// Visible reports whether anyone is looking; nothing is polled otherwise.
	Visible func() bool
	Emit    func(Snapshot)
	// File keeps the last reading between launches.
	File string
}

// Service owns the live reading of every agent's usage. It refreshes in the
// background, after a turn, when a login changes and when the app comes back
// to the front, so whatever shows usage opens on the last answer.
type Service struct {
	host    Host
	machine *Machine
	sources []Source

	ctx    context.Context
	cancel context.CancelFunc
	wg     sync.WaitGroup

	mu        sync.Mutex
	reports   map[string]Report
	accounts  map[string]AccountLimits
	scannedAt map[string]time.Time
	askedAt   map[string]time.Time
	updatedAt int64
	syncing   map[string]int
	inflight  map[string]*syncCall
	turns     map[string]*time.Timer
	saveTimer *time.Timer
	emitTimer *time.Timer
	stopped   bool
}

type syncCall struct {
	done  chan struct{}
	fresh bool
}

// NewService makes a service on its last saved reading.
func NewService(host Host, machine *Machine) *Service {
	ctx, cancel := context.WithCancel(context.Background())
	s := &Service{
		host: host, machine: machine, sources: sources, ctx: ctx, cancel: cancel,
		reports: map[string]Report{}, accounts: map[string]AccountLimits{}, scannedAt: map[string]time.Time{}, askedAt: map[string]time.Time{}, syncing: map[string]int{},
		inflight: map[string]*syncCall{}, turns: map[string]*time.Timer{},
	}
	s.load()
	return s
}

// Start begins the background refreshes.
func (s *Service) Start() {
	s.wg.Add(1)
	go func() {
		defer s.wg.Done()
		s.loop()
	}()
}

func (s *Service) loop() {
	warmup := time.NewTimer(warmupAfter)
	defer warmup.Stop()
	refresh := time.NewTicker(refreshEvery)
	defer refresh.Stop()
	// Logins are a handful of small files with no change event of their own.
	logins := time.NewTicker(watchLogins)
	defer logins.Stop()
	seen := s.loginTimes()
	for {
		select {
		case <-s.ctx.Done():
			return
		case <-warmup.C:
			s.background("", false)
		case <-refresh.C:
			if s.host.Visible() {
				s.background("", false)
			}
		case <-logins.C:
			now := s.loginTimes()
			for id, at := range now {
				if !at.Equal(seen[id]) {
					s.background(id, true)
				}
			}
			seen = now
		}
	}
}

// background refreshes without holding up the loop.
func (s *Service) background(id string, fresh bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.stopped {
		return
	}
	s.wg.Add(1)
	go func() {
		defer s.wg.Done()
		s.Refresh(RefreshOptions{AdapterID: id, Fresh: fresh})
	}()
}

// loginTimes is when each agent's credentials last changed.
func (s *Service) loginTimes() map[string]time.Time {
	out := map[string]time.Time{}
	for _, src := range s.sources {
		var latest time.Time
		for _, rel := range src.Credentials {
			if st, err := os.Stat(s.machine.path(rel)); err == nil && st.ModTime().After(latest) {
				latest = st.ModTime()
			}
		}
		if len(src.Credentials) > 0 {
			for _, id := range src.IDs {
				out[id] = latest
			}
		}
	}
	return out
}

// Stop ends the background work and saves the last reading.
func (s *Service) Stop() {
	s.mu.Lock()
	if s.stopped {
		s.mu.Unlock()
		return
	}
	s.stopped = true
	for _, t := range s.turns {
		t.Stop()
	}
	if s.emitTimer != nil {
		s.emitTimer.Stop()
	}
	unsaved := s.saveTimer != nil && s.saveTimer.Stop()
	s.mu.Unlock()
	s.cancel()
	if unsaved {
		s.save()
	}
	s.wg.Wait()
}

// State is the last reading.
func (s *Service) State() Snapshot {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.stateLocked()
}

func (s *Service) stateLocked() Snapshot {
	snap := Snapshot{Reports: make([]Report, 0, len(s.reports)), UpdatedAt: s.updatedAt, SyncingIDs: []string{}}
	for _, r := range s.reports {
		snap.Reports = append(snap.Reports, r)
	}
	slices.SortFunc(snap.Reports, func(a, b Report) int { return compareIDs(a.AdapterID, b.AdapterID) })
	sortReports(snap.Reports)
	for _, key := range slices.Sorted(maps.Keys(s.accounts)) {
		snap.Accounts = append(snap.Accounts, s.accounts[key])
	}
	for id := range s.syncing {
		snap.SyncingIDs = append(snap.SyncingIDs, id)
	}
	slices.Sort(snap.SyncingIDs)
	snap.Syncing = len(snap.SyncingIDs) > 0
	return snap
}

func compareIDs(a, b string) int {
	switch {
	case a < b:
		return -1
	case a > b:
		return 1
	}
	return 0
}

// emit passes the reading on. Agents starting and finishing together share
// one push.
func (s *Service) emit() {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.stopped || s.host.Emit == nil || s.emitTimer != nil {
		return
	}
	s.emitTimer = time.AfterFunc(emitAfter, func() {
		s.mu.Lock()
		s.emitTimer = nil
		snap, stopped := s.stateLocked(), s.stopped
		s.mu.Unlock()
		if !stopped {
			s.host.Emit(snap)
		}
	})
}

// TurnEnded reads an agent again once what it just did is on record. Turns
// ending close together share one read. account is the one it ran on.
func (s *Service) TurnEnded(id, account string) {
	src, ok := sourceFor(s.sources, id)
	if !ok {
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.stopped {
		return
	}
	if t := s.turns[id]; t != nil {
		t.Stop()
	}
	s.turns[id] = time.AfterFunc(turnSettle, func() {
		s.mu.Lock()
		delete(s.turns, id)
		delete(s.scannedAt, id)
		if src.Every == 0 {
			delete(s.askedAt, id)
			delete(s.askedAt, accountKey(id, account))
		}
		s.mu.Unlock()
		s.background(id, false)
	})
}

// Focused catches up when the app comes back to the front.
func (s *Service) Focused() {
	s.mu.Lock()
	stale := time.Since(time.UnixMilli(s.updatedAt)) >= focusStale
	s.mu.Unlock()
	if stale {
		s.background("", false)
	}
}

// AgentsChanged drops the agents no longer in use and reads new ones.
func (s *Service) AgentsChanged() {
	for _, ref := range s.inUse() {
		s.mu.Lock()
		report, known := s.reports[ref.ID]
		known = known && report.AccountID == ref.Account
		for _, other := range ref.Others {
			_, read := s.accounts[accountKey(ref.ID, other.ID)]
			known = known && read
		}
		s.mu.Unlock()
		if !known {
			s.background(ref.ID, false)
		}
	}
}

// inUse lists the agents to read, forgetting the reports of any others.
func (s *Service) inUse() []AdapterRef {
	var refs []AdapterRef
	for _, ref := range s.host.Agents() {
		if _, ok := sourceFor(s.sources, ref.ID); ok {
			refs = append(refs, ref)
		}
	}
	s.mu.Lock()
	dropped := false
	for id := range s.reports {
		if !slices.ContainsFunc(refs, func(r AdapterRef) bool { return r.ID == id }) {
			delete(s.reports, id)
			delete(s.scannedAt, id)
			delete(s.askedAt, id)
			dropped = true
		}
	}
	for key, its := range s.accounts {
		if !slices.ContainsFunc(refs, func(r AdapterRef) bool {
			return r.ID == its.AdapterID && slices.ContainsFunc(r.Others, func(o AccountRef) bool { return o.ID == its.AccountID })
		}) {
			delete(s.accounts, key)
			delete(s.askedAt, key)
			dropped = true
		}
	}
	if dropped {
		s.scheduleSaveLocked()
	}
	s.mu.Unlock()
	if dropped {
		s.emit()
	}
	return refs
}

// RefreshOptions narrows a refresh.
type RefreshOptions struct {
	// AdapterID reads one agent; empty reads every one in use.
	AdapterID string `json:"adapterId,omitempty"`
	// Fresh is an explicit ask: token totals are counted again, and neither a
	// read already under way nor a recent answer is enough.
	Fresh bool `json:"fresh,omitempty"`
}

// LimitResetAt is when an agent that just ran out can be used again, in unix
// milliseconds: the last of its spent windows to reset. 0 when it doesn't say.
// account is the one that ran out.
func (s *Service) LimitResetAt(id, account string) int64 {
	if !Reports(id) {
		return 0
	}
	s.Refresh(RefreshOptions{AdapterID: id, Fresh: true})
	return spentUntil(s.limitsOn(id, account), time.Now())
}

// limitsOn is what was last read for one of an agent's accounts.
func (s *Service) limitsOn(id, account string) *Limits {
	s.mu.Lock()
	defer s.mu.Unlock()
	if report, ok := s.reports[id]; ok && report.AccountID == account {
		return report.Limits
	}
	return s.accounts[accountKey(id, account)].Limits
}

func accountKey(id, account string) string { return id + "@" + account }

func spentUntil(limits *Limits, now time.Time) int64 {
	if limits == nil {
		return 0
	}
	var plan, scoped int64
	for _, w := range limits.Windows {
		// Rounded to whole percents, a spent window can read 99.
		switch {
		case w.Kind == KindExtra || w.UsedPercent < 99 || w.ResetsAtMs <= now.UnixMilli():
		case w.Scoped:
			scoped = max(scoped, w.ResetsAtMs)
		default:
			plan = max(plan, w.ResetsAtMs)
		}
	}
	// One model's window is only it when the plan itself has some left.
	if plan == 0 {
		return scoped
	}
	return plan
}

// Refresh reads the agents side by side and returns the reading.
func (s *Service) Refresh(opts RefreshOptions) Snapshot {
	var wg sync.WaitGroup
	for _, ref := range s.inUse() {
		if opts.AdapterID != "" && ref.ID != opts.AdapterID {
			continue
		}
		wg.Add(1)
		go func() {
			defer wg.Done()
			s.sync(ref, opts.Fresh)
		}()
	}
	wg.Wait()
	return s.State()
}

func (s *Service) sync(ref AdapterRef, fresh bool) {
	s.mu.Lock()
	for s.inflight[ref.ID] != nil {
		call := s.inflight[ref.ID]
		s.mu.Unlock()
		<-call.done
		if !fresh || call.fresh {
			return
		}
		s.mu.Lock()
	}
	if s.stopped {
		s.mu.Unlock()
		return
	}
	call := &syncCall{done: make(chan struct{}), fresh: fresh}
	s.inflight[ref.ID] = call
	s.syncing[ref.ID]++
	s.mu.Unlock()
	s.emit()

	s.read(ref, fresh)
	if len(ref.Others) > 0 {
		s.emit()
		s.readOthers(ref, fresh)
	}

	s.mu.Lock()
	delete(s.inflight, ref.ID)
	delete(s.syncing, ref.ID)
	s.mu.Unlock()
	close(call.done)
	s.emit()
}

func (s *Service) read(ref AdapterRef, fresh bool) {
	src, _ := sourceFor(s.sources, ref.ID)
	s.mu.Lock()
	report, known := s.reports[ref.ID]
	due := !known || fresh || time.Since(s.scannedAt[ref.ID]) >= scanEvery
	last := report.Limits
	if report.AccountID != ref.Account {
		last = nil // another account's
	}
	live := func(l *Limits) bool { return l != nil && l.Source == sourceLive }
	ask := src.Limits != nil && (fresh || !live(last) || time.Since(s.askedAt[ref.ID]) >= max(askEvery, src.Every))
	s.mu.Unlock()

	ctx, cancel := context.WithTimeout(s.ctx, refreshWithin)
	defer cancel()
	limits, err := (*Limits)(nil), error(nil)
	if !ask && live(last) {
		limits = last
	}
	done := make(chan struct{})
	go func() {
		defer close(done)
		if ask {
			limits, err = src.Limits(ctx, s.machine.on(ref.Env), ref)
		}
	}()
	scanned := src.Scan != nil && due
	if scanned || !known {
		report = Report{AdapterID: ref.ID, ByModel: []ModelStat{}, Daily: []DayStat{}}
		if src.Scan != nil {
			src.Scan(&report, s.machine)
		}
		finalizeReport(&report)
		if len(ref.Others) > 0 || ref.Account != "" {
			report.Limits = nil // from its records, which don't say whose
		}
	}
	<-done
	if s.ctx.Err() != nil {
		return
	}
	switch {
	case limits != nil:
		report.Limits = limits
	case err != nil && live(last):
		report.Limits = last // couldn't ask: the last answer stands
	case report.AccountID != ref.Account:
		report.Limits = nil
	case err == nil && live(report.Limits):
		report.Limits = nil // nothing to report any more: signed out, say
	}
	now := time.Now()
	report.Name, report.AccountID, report.FetchedAt = ref.Name, ref.Account, now.UnixMilli()

	s.mu.Lock()
	defer s.mu.Unlock()
	if scanned {
		s.scannedAt[ref.ID] = now
	}
	if ask && err == nil {
		s.askedAt[ref.ID] = now
	}
	s.updatedAt = now.UnixMilli()
	if report.Limits == nil && report.Totals.TotalTokens == 0 && !src.Always {
		delete(s.reports, ref.ID)
	} else {
		s.reports[ref.ID] = report
	}
	s.scheduleSaveLocked()
}

// readOthers reads how much the agent's further accounts have left.
func (s *Service) readOthers(ref AdapterRef, fresh bool) {
	src, _ := sourceFor(s.sources, ref.ID)
	if src.Limits == nil {
		return
	}
	for _, other := range ref.Others {
		key := accountKey(ref.ID, other.ID)
		s.mu.Lock()
		last, known := s.accounts[key]
		// Nothing is worked on with most of them, so they change seldom.
		due := fresh || !known || time.Since(s.askedAt[key]) >= refreshEvery
		s.mu.Unlock()
		if !due || s.ctx.Err() != nil {
			continue
		}
		ctx, cancel := context.WithTimeout(s.ctx, refreshWithin)
		limits, err := src.Limits(ctx, s.machine.on(other.Env), ref)
		cancel()
		if s.ctx.Err() != nil {
			return
		}
		if err != nil {
			limits = last.Limits
		}
		now := time.Now()
		s.mu.Lock()
		if err == nil {
			s.askedAt[key] = now
		}
		s.accounts[key] = AccountLimits{AdapterID: ref.ID, AccountID: other.ID, Limits: limits, FetchedAt: now.UnixMilli()}
		s.scheduleSaveLocked()
		s.mu.Unlock()
	}
}

// ── Between launches ────────────────────────────────────────────────────────

func (s *Service) load() {
	b, err := os.ReadFile(s.host.File)
	if err != nil {
		return
	}
	var saved Snapshot
	if json.Unmarshal(b, &saved) != nil {
		return
	}
	for _, r := range saved.Reports {
		if r.AdapterID != "" {
			s.reports[r.AdapterID] = r
		}
	}
	for _, its := range saved.Accounts {
		s.accounts[accountKey(its.AdapterID, its.AccountID)] = its
	}
	s.updatedAt = saved.UpdatedAt
}

func (s *Service) scheduleSaveLocked() {
	if s.host.File == "" || s.stopped {
		return
	}
	if s.saveTimer != nil {
		s.saveTimer.Stop()
	}
	s.saveTimer = time.AfterFunc(saveAfter, s.save)
}

// save writes the reading in one step. Failing costs only the next launch's
// first look.
func (s *Service) save() {
	b, err := json.Marshal(s.State())
	if err != nil {
		return
	}
	tmp, err := os.CreateTemp(filepath.Dir(s.host.File), ".usage-*.tmp")
	if err != nil {
		return
	}
	defer os.Remove(tmp.Name())
	_, err = tmp.Write(b)
	if cerr := tmp.Close(); err == nil && cerr == nil {
		_ = os.Rename(tmp.Name(), s.host.File)
	}
}
