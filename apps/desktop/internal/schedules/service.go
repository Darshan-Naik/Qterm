package schedules

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"

	"qterm/internal/mdtext"
)

// Host lets the scheduler start sessions, deliver prompts, and cancel active turns.
type Host interface {
	// IsBusy: the session's agent is mid-turn, or stopped on the user.
	IsBusy(sessionID string) bool
	// OpenSession reports whether the session can take a run, bringing one
	// back that was archived since the last.
	OpenSession(sessionID string) bool
	StartSession(a Schedule) (sessionID string, err error)
	// RetireSession puts away the session a finished run had to itself. One
	// the user pinned, or pointed the schedule at, stays.
	RetireSession(sessionID string)
	// IsBot: the session is a bot's own chat.
	IsBot(sessionID string) bool
	Deliver(sessionID, prompt string) error
	// WaitTurn waits for the session's agent to finish the turn started
	// after since, and returns its reply (or stops promptly when ctx cancels).
	WaitTurn(ctx context.Context, sessionID string, since time.Time, timeout time.Duration) (string, error)
	// Interrupt stops an in-flight turn on sessionID when a run is cancelled.
	Interrupt(sessionID string) error
	// ApplyChoices puts a run's model, effort and mode on its session's chat.
	ApplyChoices(sessionID string, choices ChatChoices)
	Persist(list []Schedule)
	EmitChanged()
}

var errBusy = errors.New("Its session is in the middle of something. Try again when it is idle.")

const (
	tickMS      = 30 * time.Second
	missedGrace = 30 * time.Minute
	// A one-off has no next time, so it runs however late the app gets to it,
	// up to a day.
	onceGrace = 24 * time.Hour
	// After a launch or a wake, before anything is started. macOS wakes
	// briefly on its own and goes straight back to sleep: an agent started in
	// one of those is frozen mid-turn seconds later.
	settleMS = 45 * time.Second
)

type activeRun struct {
	runID     string
	sessionID string
	cancel    context.CancelFunc
	cancelled bool
	// quiet: the turn isn't announced when it ends.
	quiet bool
}

// Service owns schedules and the slow clock they run on.
type Service struct {
	mu        sync.Mutex
	items     []Schedule
	host      Host
	stopCh    chan struct{}
	settledAt time.Time
	lastTick  time.Time
	running   map[string]*activeRun // schedule id → active run
	// oncePoll is how often a one-off waiting for its session looks again.
	oncePoll time.Duration
}

// NewService loads schedules, reconciles any stale running entries from a
// previous exit, and starts the clock when Start is called.
func NewService(initial []Schedule, host Host) *Service {
	items := make([]Schedule, len(initial))
	reconciled := false
	now := time.Now().UnixMilli()
	for i, a := range initial {
		runs := make([]Run, len(a.Runs))
		copy(runs, a.Runs)
		for j := range runs {
			if inFlight(runs[j].Status) {
				runs[j].Status = StatusFailed
				runs[j].Error = "Interrupted when the app closed."
				if runs[j].EndedAt == 0 {
					runs[j].EndedAt = now
				}
				reconciled = true
			}
		}
		a.Runs = runs
		items[i] = a
	}
	svc := &Service{
		items:     items,
		host:      host,
		stopCh:    make(chan struct{}),
		settledAt: time.Now().Add(settleMS),
		running:   map[string]*activeRun{},
		oncePoll:  tickMS,
	}
	if reconciled && host != nil {
		svc.persistLocked()
	}
	return svc
}

// Start begins the tick loop.
func (s *Service) Start() {
	go s.loop()
}

// Stop ends the tick loop and cancels any active runs.
func (s *Service) Stop() {
	select {
	case <-s.stopCh:
	default:
		close(s.stopCh)
	}
	s.mu.Lock()
	var cancels []context.CancelFunc
	for _, ar := range s.running {
		ar.cancelled = true
		if ar.cancel != nil {
			cancels = append(cancels, ar.cancel)
		}
	}
	s.mu.Unlock()
	for _, cancel := range cancels {
		cancel()
	}
}

func (s *Service) loop() {
	t := time.NewTicker(tickMS)
	defer t.Stop()
	for {
		select {
		case <-s.stopCh:
			return
		case <-t.C:
			s.tick()
		}
	}
}

func (s *Service) tick() {
	now := time.Now()
	if s.wokeUp(now) || now.Before(s.settledAt) {
		return
	}
	s.tickAt(now)
}

// wokeUp notices the machine slept: the wall clock moved on further than the
// ticks did. Nothing is started until it has stayed awake a while.
func (s *Service) wokeUp(now time.Time) bool {
	wall := now.Round(0)
	last := s.lastTick
	s.lastTick = wall
	if last.IsZero() || wall.Sub(last) < 2*tickMS {
		return false
	}
	s.settledAt = now.Add(settleMS)
	return true
}

func (s *Service) tickAt(now time.Time) {
	s.mu.Lock()
	defer s.mu.Unlock()
	changed := false
	for i := range s.items {
		a := &s.items[i]
		if !a.Enabled {
			continue
		}
		if a.ExpiresAt != nil && now.UnixMilli() >= *a.ExpiresAt {
			a.Enabled = false
			changed = true
			continue
		}
		if a.NextRunAt <= 0 || now.UnixMilli() < a.NextRunAt || s.running[a.ID] != nil {
			continue
		}
		changed = true
		scheduledFor := a.NextRunAt
		if a.Timing.Kind == KindOnce {
			if now.UnixMilli()-scheduledFor > onceGrace.Milliseconds() {
				a.Enabled = false
				s.pushRunLocked(a, endedRun(scheduledFor, now, StatusMissed, ""))
				continue
			}
			// Stays on until its run begins, so one the app closes on is still due.
			ctx, ar := s.claimLocked(a.ID)
			go s.runOnce(ctx, ar, a.ID, scheduledFor)
			continue
		}
		next, err := NextRunAfter(a.Timing, now)
		if err != nil {
			// A schedule that stopped making sense: stop trying.
			a.Enabled = false
			s.pushRunLocked(a, endedRun(scheduledFor, now, StatusFailed, err.Error()))
			continue
		}
		// Moved on before the run starts, so a slow start isn't taken for a run
		// that is still due.
		a.NextRunAt = next.UnixMilli()
		if a.Timing.Kind == KindCron && now.UnixMilli()-scheduledFor > missedGrace.Milliseconds() {
			s.pushRunLocked(a, endedRun(scheduledFor, now, StatusMissed, ""))
			continue
		}
		ctx, ar := s.claimLocked(a.ID)
		go s.runDue(ctx, ar, a.ID, scheduledFor)
	}
	if changed {
		s.persistLocked()
	}
}

func (s *Service) runDue(ctx context.Context, ar *activeRun, id string, scheduledFor int64) {
	if err := s.begin(ar, id); err != nil {
		s.release(ar, id)
		s.recordUnstarted(id, scheduledFor, err)
		return
	}
	s.execute(ctx, ar, id, scheduledFor, TriggerScheduled)
}

// runOnce runs a one-off. One that finds its session at work waits for it:
// there is no next slot to be the retry.
func (s *Service) runOnce(ctx context.Context, ar *activeRun, id string, scheduledFor int64) {
	poll := time.NewTicker(s.oncePoll)
	defer poll.Stop()
	deadline := time.Now().Add(MaxRunWait)
	for {
		a, ok := s.Get(id)
		if !ok || !a.Enabled || a.NextRunAt != scheduledFor {
			// Deleted, paused or moved to another time while it waited.
			s.release(ar, id)
			return
		}
		if a.SessionID == "" || s.host == nil || !s.host.IsBusy(a.SessionID) || time.Now().After(deadline) {
			break
		}
		select {
		case <-poll.C:
		case <-ctx.Done():
			if !s.stopping() {
				s.turnOff(id)
			}
			s.release(ar, id)
			return
		}
	}
	s.turnOff(id)
	s.runDue(ctx, ar, id, scheduledFor)
}

// stopping: the app is closing.
func (s *Service) stopping() bool {
	select {
	case <-s.stopCh:
		return true
	default:
		return false
	}
}

// turnOff ends a one-off whose time has come.
func (s *Service) turnOff(id string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.items {
		if s.items[i].ID == id {
			s.items[i].Enabled = false
			s.persistLocked()
			return
		}
	}
}

func endedRun(scheduledFor int64, now time.Time, status, why string) Run {
	return Run{
		ID: uuid.NewString(), ScheduledFor: scheduledFor, StartedAt: now.UnixMilli(),
		EndedAt: now.UnixMilli(), Status: status, Trigger: TriggerScheduled, Error: why,
	}
}

// claimLocked marks a schedule as running.
func (s *Service) claimLocked(id string) (context.Context, *activeRun) {
	ctx, cancel := context.WithCancel(context.Background())
	ar := &activeRun{cancel: cancel}
	s.running[id] = ar
	return ctx, ar
}

func (s *Service) release(ar *activeRun, id string) {
	ar.cancel()
	s.mu.Lock()
	if s.running[id] == ar {
		delete(s.running, id)
	}
	s.mu.Unlock()
}

// recordUnstarted puts a scheduled run that never began on the record.
func (s *Service) recordUnstarted(id string, scheduledFor int64, why error) {
	run := endedRun(scheduledFor, time.Now(), StatusFailed, why.Error())
	if errors.Is(why, errBusy) {
		run.Status, run.Error = StatusSkippedBusy, ""
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.items {
		if s.items[i].ID == id {
			s.pushRunLocked(&s.items[i], run)
			s.persistLocked()
			return
		}
	}
}

// begin picks the session a run goes to. A run that comes due while the last
// one's session is still at work is skipped, not queued: the next is the retry.
func (s *Service) begin(ar *activeRun, id string) error {
	a, ok := s.Get(id)
	if !ok {
		return fmt.Errorf("Schedule not found.")
	}
	if s.host == nil {
		return fmt.Errorf("Schedules are not ready.")
	}
	if a.SessionID != "" && s.host.IsBusy(a.SessionID) {
		return errBusy
	}
	sessionID := ""
	if a.SessionMode == SessionSame {
		if a.SessionID != "" && s.host.OpenSession(a.SessionID) {
			sessionID = a.SessionID
		}
	} else if a.SessionID != "" {
		s.host.RetireSession(a.SessionID)
	}
	if sessionID == "" {
		var err error
		if sessionID, err = s.host.StartSession(a); err != nil {
			return err
		}
	}
	s.mu.Lock()
	ar.sessionID = sessionID
	ar.quiet = a.Notify != NotifyAlways
	s.mu.Unlock()
	return nil
}

// execute sends a run that has its session, and follows it to its end.
func (s *Service) execute(ctx context.Context, ar *activeRun, id string, scheduledFor int64, trigger string) {
	defer s.release(ar, id)
	a, ok := s.Get(id)
	if !ok {
		return
	}
	run := Run{
		ID: uuid.NewString(), ScheduledFor: scheduledFor, StartedAt: time.Now().UnixMilli(),
		Status: StatusRunning, Trigger: trigger,
	}
	s.mu.Lock()
	ar.runID = run.ID
	run.SessionID = ar.sessionID
	cancelled := ar.cancelled || ctx.Err() != nil
	s.mu.Unlock()
	if cancelled {
		run.Status = StatusCancelled
		run.EndedAt = time.Now().UnixMilli()
		s.recordRun(id, run)
		return
	}
	if !a.Chat.IsZero() {
		s.host.ApplyChoices(run.SessionID, *a.Chat)
	}
	s.recordRun(id, run)

	since := time.Now()
	reply := ""
	err := s.host.Deliver(run.SessionID, FormatScheduledPrompt(a.Name, a.Prompt, a.Notify, s.host.IsBot(run.SessionID)))
	if err == nil {
		reply, err = s.host.WaitTurn(ctx, run.SessionID, since, MaxRunWait)
	}
	s.mu.Lock()
	cancelled = ar.cancelled || ctx.Err() != nil
	s.mu.Unlock()
	s.updateRun(id, run.ID, func(r *Run) {
		r.EndedAt = time.Now().UnixMilli()
		switch {
		case cancelled:
			r.Status = StatusCancelled
			r.Error = ""
		case err != nil:
			r.Status = StatusFailed
			r.Error = err.Error()
		default:
			r.Status = StatusCompleted
			r.Summary = mdtext.Summary(reply, 200)
		}
	})
}

// QuietRunIn reports whether a run under way in a session isn't to be announced
// when its turn ends: it calls notify_user when it has something.
func (s *Service) QuietRunIn(sessionID string) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, ar := range s.running {
		if ar.sessionID == sessionID && ar.quiet {
			return true
		}
	}
	return false
}

// NoteWaiting marks the run under way in a session as stopped on the user, or
// back at work.
func (s *Service) NoteWaiting(sessionID string, waiting bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	from, to := StatusRunning, StatusWaiting
	if !waiting {
		from, to = to, from
	}
	for id, ar := range s.running {
		if ar.sessionID != sessionID || ar.runID == "" {
			continue
		}
		for i := range s.items {
			if s.items[i].ID != id {
				continue
			}
			for j := range s.items[i].Runs {
				if r := &s.items[i].Runs[j]; r.ID == ar.runID && r.Status == from {
					r.Status = to
					s.persistLocked()
				}
			}
		}
	}
}

func inFlight(status string) bool { return status == StatusRunning || status == StatusWaiting }

// CancelRun stops an in-flight run for schedule id.
func (s *Service) CancelRun(id string) error {
	s.mu.Lock()
	ar := s.running[id]
	if ar == nil {
		s.mu.Unlock()
		return fmt.Errorf("That schedule is not running.")
	}
	ar.cancelled = true
	runID := ar.runID
	sessionID := ar.sessionID
	cancel := ar.cancel
	if runID != "" {
		for i := range s.items {
			if s.items[i].ID != id {
				continue
			}
			for j := range s.items[i].Runs {
				if s.items[i].Runs[j].ID == runID && inFlight(s.items[i].Runs[j].Status) {
					s.items[i].Runs[j].Status = StatusCancelled
					s.items[i].Runs[j].EndedAt = time.Now().UnixMilli()
					s.items[i].Runs[j].Error = ""
					s.persistLocked()
					break
				}
			}
			break
		}
	}
	s.mu.Unlock()

	if cancel != nil {
		cancel()
	}
	if sessionID != "" && s.host != nil {
		_ = s.host.Interrupt(sessionID)
	}
	return nil
}

// IsRunning reports whether schedule id currently has a run in flight.
func (s *Service) IsRunning(id string) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.running[id] != nil
}

// updateRun edits one recorded run in place and persists.
func (s *Service) updateRun(id, runID string, edit func(*Run)) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.items {
		if s.items[i].ID != id {
			continue
		}
		for j := range s.items[i].Runs {
			if s.items[i].Runs[j].ID == runID {
				edit(&s.items[i].Runs[j])
				s.persistLocked()
				return
			}
		}
		return
	}
}

// recordRun puts a run that started at the top of the history.
func (s *Service) recordRun(id string, run Run) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.items {
		if s.items[i].ID != id {
			continue
		}
		s.pushRunLocked(&s.items[i], run)
		s.items[i].LastRunAt = run.StartedAt
		s.items[i].SessionID = run.SessionID
		s.persistLocked()
		return
	}
}

func (s *Service) pushRunLocked(a *Schedule, run Run) {
	if isStarted(run) {
		a.RunCount++
	}
	rest := a.Runs
	// Slot after slot slept through reads as one line, not thirty.
	if run.Status == StatusMissed && len(rest) > 0 && rest[0].Status == StatusMissed {
		rest = rest[1:]
	}
	a.Runs = append([]Run{run}, rest...)
	if len(a.Runs) > MaxRuns {
		a.Runs = a.Runs[:MaxRuns]
	}
}

func isStarted(run Run) bool {
	return run.Status != StatusMissed && run.Status != StatusSkippedBusy
}

func (s *Service) persistLocked() {
	if s.host == nil {
		return
	}
	out := make([]Schedule, len(s.items))
	for i, a := range s.items {
		runs := make([]Run, len(a.Runs))
		copy(runs, a.Runs)
		a.Runs = runs
		out[i] = a
	}
	s.host.Persist(out)
	s.host.EmitChanged()
}

// List returns a deep copy of all schedules and their run histories.
func (s *Service) List() []Schedule {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make([]Schedule, len(s.items))
	for i, a := range s.items {
		runs := make([]Run, len(a.Runs))
		copy(runs, a.Runs)
		a.Runs = runs
		out[i] = a
	}
	return out
}

// Get returns one schedule.
func (s *Service) Get(id string) (Schedule, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, a := range s.items {
		if a.ID == id {
			runs := make([]Run, len(a.Runs))
			copy(runs, a.Runs)
			a.Runs = runs
			return a, true
		}
	}
	return Schedule{}, false
}

// Create adds a schedule.
func (s *Service) Create(in Input, createdBy string) (Schedule, error) {
	name := strings.TrimSpace(in.Name)
	prompt := strings.TrimSpace(in.Prompt)
	if name == "" {
		return Schedule{}, fmt.Errorf("Need a name.")
	}
	if prompt == "" {
		return Schedule{}, fmt.Errorf("Need a prompt.")
	}
	if strings.TrimSpace(in.ProjectID) == "" {
		return Schedule{}, fmt.Errorf("Need a project.")
	}
	mode := in.SessionMode
	if mode == "" {
		mode = SessionSame
	}
	if mode != SessionSame && mode != SessionFresh {
		return Schedule{}, fmt.Errorf("Session mode must be same or fresh.")
	}
	notify := in.Notify
	if notify == "" {
		notify = NotifyOnAlert
	}
	switch notify {
	case NotifyAlways, NotifyOnAlert, NotifyNever:
	default:
		return Schedule{}, fmt.Errorf("Notify must be always, on-alert, or never.")
	}
	next, err := NextRunAfter(in.Timing, time.Now())
	if err != nil {
		return Schedule{}, err
	}
	if in.Timing.Kind == KindOnce {
		in.ExpiresAt = nil // over after its run anyway
	}
	enabled := true
	if in.Enabled != nil {
		enabled = *in.Enabled
	}
	now := time.Now().UnixMilli()
	a := Schedule{
		ID: uuid.NewString(), ProjectID: in.ProjectID, Name: name, Prompt: prompt,
		Timing: in.Timing, AdapterID: in.AdapterID, SessionMode: mode,
		SessionID: in.SessionID, Notify: notify, Enabled: enabled,
		NextRunAt: next.UnixMilli(), ExpiresAt: in.ExpiresAt, CreatedAt: now,
		CreatedBy: createdBy, Runs: []Run{}, Chat: cleanChoices(in.Chat),
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	s.items = append(s.items, a)
	s.persistLocked()
	return a, nil
}

// Update patches a schedule.
func (s *Service) Update(id string, patch Patch) (Schedule, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.items {
		if s.items[i].ID != id {
			continue
		}
		// A copy, so a patch refused half way changes nothing.
		next := s.items[i]
		a := &next
		if patch.Name != nil {
			name := strings.TrimSpace(*patch.Name)
			if name == "" {
				return Schedule{}, fmt.Errorf("Need a name.")
			}
			a.Name = name
		}
		if patch.Prompt != nil {
			prompt := strings.TrimSpace(*patch.Prompt)
			if prompt == "" {
				return Schedule{}, fmt.Errorf("Need a prompt.")
			}
			a.Prompt = prompt
		}
		if patch.Timing != nil {
			at, err := NextRunAfter(*patch.Timing, time.Now())
			if err != nil {
				return Schedule{}, err
			}
			// A one-off that is over runs again once it has a new time.
			if a.over() && a.ArchivedAt == 0 {
				a.Enabled = true
			}
			a.Timing = *patch.Timing
			a.NextRunAt = at.UnixMilli()
		}
		if patch.AdapterID != nil {
			a.AdapterID = *patch.AdapterID
		}
		if patch.SessionMode != nil {
			mode := *patch.SessionMode
			if mode != SessionSame && mode != SessionFresh {
				return Schedule{}, fmt.Errorf("Session mode must be same or fresh.")
			}
			a.SessionMode = mode
		}
		if patch.SessionID != nil {
			a.SessionID = *patch.SessionID
		}
		if patch.Notify != nil {
			switch *patch.Notify {
			case NotifyAlways, NotifyOnAlert, NotifyNever:
				a.Notify = *patch.Notify
			default:
				return Schedule{}, fmt.Errorf("Notify must be always, on-alert, or never.")
			}
		}
		if patch.ExpiresAtSet {
			a.ExpiresAt = patch.ExpiresAtVal
		}
		if a.Timing.Kind == KindOnce {
			a.ExpiresAt = nil
		}
		if patch.Chat != nil {
			a.Chat = cleanChoices(patch.Chat)
		}
		if patch.Archived != nil {
			if *patch.Archived {
				// Archived means paused: it can't run from the archive.
				a.ArchivedAt = time.Now().UnixMilli()
				a.Enabled = false
			} else {
				a.ArchivedAt = 0
			}
		}
		if patch.Enabled != nil && !(*patch.Enabled && a.ArchivedAt > 0) {
			resumed := *patch.Enabled && !a.Enabled
			a.Enabled = *patch.Enabled
			if resumed {
				// Counts from now: a slot long gone mustn't fire at once.
				at, err := NextRunAfter(a.Timing, time.Now())
				if err != nil {
					return Schedule{}, err
				}
				a.NextRunAt = at.UnixMilli()
				// One that paused itself on expiry would pause again at once.
				if !patch.ExpiresAtSet && a.ExpiresAt != nil && *a.ExpiresAt <= time.Now().UnixMilli() {
					a.ExpiresAt = nil
				}
			}
		}
		s.items[i] = next
		s.persistLocked()
		return next, nil
	}
	return Schedule{}, fmt.Errorf("Schedule not found.")
}

// Delete removes a schedule and cancels any active run for it.
func (s *Service) Delete(id string) error {
	s.mu.Lock()
	next := s.items[:0]
	found := false
	for _, a := range s.items {
		if a.ID == id {
			found = true
			continue
		}
		next = append(next, a)
	}
	if !found {
		s.mu.Unlock()
		return fmt.Errorf("Schedule not found.")
	}
	s.items = next
	ar := s.running[id]
	var cancel context.CancelFunc
	sessionID := ""
	if ar != nil {
		ar.cancelled = true
		cancel = ar.cancel
		sessionID = ar.sessionID
	}
	s.persistLocked()
	s.mu.Unlock()

	if cancel != nil {
		cancel()
	}
	if sessionID != "" && s.host != nil {
		_ = s.host.Interrupt(sessionID)
	}
	return nil
}

// RunNow triggers a manual run. A run that can't start is an error for whoever
// asked, not something for the history.
func (s *Service) RunNow(id string) error {
	s.mu.Lock()
	if _, ok := s.GetUnlocked(id); !ok {
		s.mu.Unlock()
		return fmt.Errorf("Schedule not found.")
	}
	if s.running[id] != nil {
		s.mu.Unlock()
		return fmt.Errorf("That schedule is already running.")
	}
	ctx, ar := s.claimLocked(id)
	s.mu.Unlock()
	if err := s.begin(ar, id); err != nil {
		s.release(ar, id)
		return err
	}
	go s.execute(ctx, ar, id, time.Now().UnixMilli(), TriggerManual)
	return nil
}

func cleanChoices(c *ChatChoices) *ChatChoices {
	if c == nil {
		return nil
	}
	out := ChatChoices{
		Model:          strings.TrimSpace(c.Model),
		Effort:         strings.TrimSpace(c.Effort),
		PermissionMode: strings.TrimSpace(c.PermissionMode),
	}
	if out.IsZero() {
		return nil
	}
	return &out
}

// GetUnlocked is for callers that already hold s.mu.
func (s *Service) GetUnlocked(id string) (Schedule, bool) {
	for _, a := range s.items {
		if a.ID == id {
			return a, true
		}
	}
	return Schedule{}, false
}
