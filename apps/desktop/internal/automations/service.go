package automations

import (
	"context"
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
)

// Host lets the scheduler start sessions, deliver prompts, and cancel active turns.
type Host interface {
	IsBusy(sessionID string) bool
	IsAlive(sessionID string) bool
	StartSession(a Automation) (sessionID string, err error)
	Deliver(sessionID, prompt string) error
	// WaitTurn waits for the session's agent to finish the turn started
	// after since, and returns its reply (or stops promptly when ctx cancels).
	WaitTurn(ctx context.Context, sessionID string, since time.Time, timeout time.Duration) (string, error)
	// Interrupt stops an in-flight turn on sessionID when a run is cancelled.
	Interrupt(sessionID string) error
	// ApplyChoices puts a run's model, effort and mode on its session's chat.
	ApplyChoices(sessionID string, choices ChatChoices)
	Notify(a Automation, title, body string)
	Persist(list []Automation)
	EmitChanged()
}

const (
	tickMS      = 30 * time.Second
	missedGrace = 30 * time.Minute
	settleMS    = 45 * time.Second
)

type activeRun struct {
	runID     string
	sessionID string
	cancel    context.CancelFunc
	cancelled bool
}

// Service owns automations and the slow schedule clock.
type Service struct {
	mu        sync.Mutex
	items     []Automation
	host      Host
	stopCh    chan struct{}
	settledAt time.Time
	running   map[string]*activeRun // automation id → active run
}

// NewService loads automations, reconciles any stale running entries from a
// previous exit, and starts the clock when Start is called.
func NewService(initial []Automation, host Host) *Service {
	items := make([]Automation, len(initial))
	reconciled := false
	now := time.Now().UnixMilli()
	for i, a := range initial {
		runs := make([]Run, len(a.Runs))
		copy(runs, a.Runs)
		for j := range runs {
			if runs[j].Status == StatusRunning {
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
	if time.Now().Before(s.settledAt) {
		return
	}
	s.tickAt(time.Now())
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
		if a.NextRunAt <= 0 || now.UnixMilli() < a.NextRunAt {
			continue
		}
		if s.running[a.ID] != nil {
			continue
		}
		scheduledFor := a.NextRunAt
		late := now.UnixMilli() - scheduledFor
		if a.Schedule.Kind == "cron" && late > missedGrace.Milliseconds() {
			s.pushRunLocked(a, Run{
				ID: uuid.NewString(), ScheduledFor: scheduledFor, StartedAt: now.UnixMilli(),
				EndedAt: now.UnixMilli(), Status: StatusMissed, Trigger: TriggerScheduled,
			})
			next, err := NextRunAfter(a.Schedule, now)
			if err == nil {
				a.NextRunAt = next.UnixMilli()
			}
			changed = true
			continue
		}
		id := a.ID
		ctx, cancel := context.WithCancel(context.Background())
		ar := &activeRun{cancel: cancel}
		s.running[id] = ar
		go s.execute(ctx, ar, id, scheduledFor, TriggerScheduled)
		next, err := NextRunAfter(a.Schedule, now)
		if err == nil {
			a.NextRunAt = next.UnixMilli()
		}
		changed = true
	}
	if changed {
		s.persistLocked()
	}
}

func (s *Service) execute(ctx context.Context, ar *activeRun, id string, scheduledFor int64, trigger string) {
	defer func() {
		ar.cancel()
		s.mu.Lock()
		if s.running[id] == ar {
			delete(s.running, id)
		}
		s.mu.Unlock()
	}()

	s.mu.Lock()
	var a Automation
	found := false
	for _, item := range s.items {
		if item.ID == id {
			a = item
			found = true
			break
		}
	}
	s.mu.Unlock()
	if !found {
		return
	}

	now := time.Now().UnixMilli()
	run := Run{
		ID: uuid.NewString(), ScheduledFor: scheduledFor, StartedAt: now,
		Status: StatusRunning, Trigger: trigger,
	}
	s.mu.Lock()
	ar.runID = run.ID
	s.mu.Unlock()

	sessionID := a.SessionID
	var err error
	if a.SessionMode == SessionFresh || sessionID == "" || (s.host != nil && !s.host.IsAlive(sessionID)) {
		if s.host == nil {
			err = fmt.Errorf("Automations are not ready.")
		} else {
			sessionID, err = s.host.StartSession(a)
		}
	}
	if err != nil {
		run.Status = StatusFailed
		run.Error = err.Error()
		run.EndedAt = time.Now().UnixMilli()
		s.finishRun(id, run, sessionID)
		return
	}
	s.mu.Lock()
	ar.sessionID = sessionID
	cancelledEarly := ar.cancelled
	s.mu.Unlock()
	if cancelledEarly || ctx.Err() != nil {
		run.Status = StatusCancelled
		run.SessionID = sessionID
		run.EndedAt = time.Now().UnixMilli()
		s.finishRun(id, run, sessionID)
		return
	}

	if s.host != nil && s.host.IsBusy(sessionID) && trigger == TriggerScheduled {
		run.Status = StatusSkippedBusy
		run.SessionID = sessionID
		run.EndedAt = time.Now().UnixMilli()
		s.finishRun(id, run, sessionID)
		return
	}

	if s.host != nil && !a.Chat.IsZero() {
		s.host.ApplyChoices(sessionID, *a.Chat)
	}
	prompt := FormatScheduledPrompt(a.Name, a.Prompt, a.Notify)
	since := time.Now()
	if s.host != nil {
		err = s.host.Deliver(sessionID, prompt)
	}
	run.SessionID = sessionID
	if err != nil {
		run.Status = StatusFailed
		run.Error = err.Error()
		run.EndedAt = time.Now().UnixMilli()
		s.finishRun(id, run, sessionID)
		return
	}
	// Record the in-flight run before waiting for the turn to complete.
	s.finishRun(id, run, sessionID)

	reply := ""
	if s.host != nil {
		reply, err = s.host.WaitTurn(ctx, sessionID, since, MaxRunWait)
	}
	s.mu.Lock()
	wasCancelled := ar.cancelled || ctx.Err() != nil
	s.mu.Unlock()

	summary := ""
	s.updateRun(id, run.ID, func(r *Run) {
		r.EndedAt = time.Now().UnixMilli()
		if wasCancelled {
			r.Status = StatusCancelled
			r.Error = ""
			return
		}
		if err != nil {
			r.Status = StatusFailed
			r.Error = err.Error()
			return
		}
		r.Status = StatusCompleted
		r.Summary = SummarizeReply(reply, 200)
		if r.Summary == "" {
			r.Summary = truncate(a.Prompt, 120)
		}
		summary = r.Summary
	})
	if !wasCancelled && err == nil && s.host != nil && a.Notify == NotifyAlways {
		body := summary
		if body == "" {
			body = "Scheduled run finished."
		}
		s.host.Notify(a, a.Name, body)
	}
}

// CancelRun stops an in-flight run for automation id.
func (s *Service) CancelRun(id string) error {
	s.mu.Lock()
	ar := s.running[id]
	if ar == nil {
		s.mu.Unlock()
		return fmt.Errorf("That automation is not running.")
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
				if s.items[i].Runs[j].ID == runID && s.items[i].Runs[j].Status == StatusRunning {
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

// IsRunning reports whether automation id currently has a run in flight.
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

// SummarizeReply is the first non-empty line of a reply, cut to n bytes.
func SummarizeReply(reply string, n int) string {
	for _, line := range strings.Split(reply, "\n") {
		line = strings.TrimSpace(strings.TrimLeft(strings.TrimSpace(line), "#*->"))
		if line != "" {
			return truncate(line, n)
		}
	}
	return ""
}

func (s *Service) finishRun(id string, run Run, sessionID string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.items {
		if s.items[i].ID != id {
			continue
		}
		s.pushRunLocked(&s.items[i], run)
		s.items[i].LastRunAt = run.StartedAt
		if sessionID != "" {
			s.items[i].SessionID = sessionID
		}
		s.persistLocked()
		return
	}
}

func (s *Service) pushRunLocked(a *Automation, run Run) {
	if isStarted(run) {
		a.RunCount++
	}
	a.Runs = append([]Run{run}, a.Runs...)
	if len(a.Runs) > MaxRuns {
		a.Runs = a.Runs[:MaxRuns]
	}
}

func isStarted(run Run) bool {
	return run.Status != StatusMissed && run.Status != StatusSkippedBusy
}

func truncate(s string, n int) string {
	s = strings.TrimSpace(s)
	if len(s) <= n {
		return s
	}
	return s[:n] + "…"
}

func (s *Service) persistLocked() {
	if s.host == nil {
		return
	}
	out := make([]Automation, len(s.items))
	for i, a := range s.items {
		runs := make([]Run, len(a.Runs))
		copy(runs, a.Runs)
		a.Runs = runs
		out[i] = a
	}
	s.host.Persist(out)
	s.host.EmitChanged()
}

// List returns a deep copy of all automations and their run histories.
func (s *Service) List() []Automation {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make([]Automation, len(s.items))
	for i, a := range s.items {
		runs := make([]Run, len(a.Runs))
		copy(runs, a.Runs)
		a.Runs = runs
		out[i] = a
	}
	return out
}

// Get returns one automation.
func (s *Service) Get(id string) (Automation, bool) {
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
	return Automation{}, false
}

// Create adds an automation.
func (s *Service) Create(in Input, createdBy string) (Automation, error) {
	name := strings.TrimSpace(in.Name)
	prompt := strings.TrimSpace(in.Prompt)
	if name == "" {
		return Automation{}, fmt.Errorf("Need a name.")
	}
	if prompt == "" {
		return Automation{}, fmt.Errorf("Need a prompt.")
	}
	if strings.TrimSpace(in.ProjectID) == "" {
		return Automation{}, fmt.Errorf("Need a project.")
	}
	mode := in.SessionMode
	if mode == "" {
		mode = SessionSame
	}
	if mode != SessionSame && mode != SessionFresh {
		return Automation{}, fmt.Errorf("Session mode must be same or fresh.")
	}
	notify := in.Notify
	if notify == "" {
		notify = NotifyOnAlert
	}
	switch notify {
	case NotifyAlways, NotifyOnAlert, NotifyNever:
	default:
		return Automation{}, fmt.Errorf("Notify must be always, on-alert, or never.")
	}
	next, err := NextRunAfter(in.Schedule, time.Now())
	if err != nil {
		return Automation{}, err
	}
	enabled := true
	if in.Enabled != nil {
		enabled = *in.Enabled
	}
	now := time.Now().UnixMilli()
	a := Automation{
		ID: uuid.NewString(), ProjectID: in.ProjectID, Name: name, Prompt: prompt,
		Schedule: in.Schedule, AdapterID: in.AdapterID, SessionMode: mode,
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

// Update patches an automation.
func (s *Service) Update(id string, patch Patch) (Automation, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.items {
		if s.items[i].ID != id {
			continue
		}
		a := &s.items[i]
		if patch.Name != nil {
			name := strings.TrimSpace(*patch.Name)
			if name == "" {
				return Automation{}, fmt.Errorf("Need a name.")
			}
			a.Name = name
		}
		if patch.Prompt != nil {
			prompt := strings.TrimSpace(*patch.Prompt)
			if prompt == "" {
				return Automation{}, fmt.Errorf("Need a prompt.")
			}
			a.Prompt = prompt
		}
		if patch.Schedule != nil {
			next, err := NextRunAfter(*patch.Schedule, time.Now())
			if err != nil {
				return Automation{}, err
			}
			a.Schedule = *patch.Schedule
			a.NextRunAt = next.UnixMilli()
		}
		if patch.AdapterID != nil {
			a.AdapterID = *patch.AdapterID
		}
		if patch.SessionMode != nil {
			mode := *patch.SessionMode
			if mode != SessionSame && mode != SessionFresh {
				return Automation{}, fmt.Errorf("Session mode must be same or fresh.")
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
				return Automation{}, fmt.Errorf("Notify must be always, on-alert, or never.")
			}
		}
		if patch.ExpiresAtSet {
			a.ExpiresAt = patch.ExpiresAtVal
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
			a.Enabled = *patch.Enabled
			if a.Enabled {
				next, err := NextRunAfter(a.Schedule, time.Now())
				if err == nil {
					a.NextRunAt = next.UnixMilli()
				}
			}
		}
		out := *a
		s.persistLocked()
		return out, nil
	}
	return Automation{}, fmt.Errorf("Automation not found.")
}

// Delete removes an automation and cancels any active run for it.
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
		return fmt.Errorf("Automation not found.")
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

// RunNow triggers a manual run.
func (s *Service) RunNow(id string) error {
	s.mu.Lock()
	_, ok := s.GetUnlocked(id)
	if !ok {
		s.mu.Unlock()
		return fmt.Errorf("Automation not found.")
	}
	if s.running[id] != nil {
		s.mu.Unlock()
		return fmt.Errorf("That automation is already running.")
	}
	ctx, cancel := context.WithCancel(context.Background())
	ar := &activeRun{cancel: cancel}
	s.running[id] = ar
	s.mu.Unlock()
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
func (s *Service) GetUnlocked(id string) (Automation, bool) {
	for _, a := range s.items {
		if a.ID == id {
			return a, true
		}
	}
	return Automation{}, false
}
