package update

import (
	"context"
	"errors"
	"strings"
	"sync"
	"time"
)

// What the updater is up to. Checking isn't one of them: passing through it
// would take a ready update's button away and then put it back.
const (
	StatusIdle        = "idle"
	StatusAvailable   = "available"
	StatusDownloading = "downloading"
	StatusReady       = "ready"
	StatusInstalling  = "installing"
	StatusUpdated     = "updated"
	StatusError       = "error"
	// StatusUpToDate is only ever an answer to a check someone asked for.
	StatusUpToDate = "up-to-date"

	PhaseCheck    = "check"
	PhaseDownload = "download"
)

// State is the updater as the windows see it.
type State struct {
	Status         string `json:"status"`
	CurrentVersion string `json:"currentVersion"`
	LatestVersion  string `json:"latestVersion"`
	ReleaseNotes   string `json:"releaseNotes"`
	ReleaseURL     string `json:"releaseUrl"`
	// Message says what went wrong, with StatusError; ErrorPhase says in what.
	Message    string `json:"message"`
	ErrorPhase string `json:"errorPhase"`
	Bytes      int64  `json:"bytes"`
	Total      int64  `json:"total"`
	Checking   bool   `json:"checking"`
	// LastCheckedAt is in milliseconds; 0 before the first look.
	LastCheckedAt int64 `json:"lastCheckedAt"`
	// CanInstall is false in a dev build: it finds updates and never fetches.
	CanInstall bool `json:"canInstall"`
}

// Options is what the service works with.
type Options struct {
	Current    string
	CanInstall bool
	// Look asks for the newest release.
	Look func(ctx context.Context) (Status, error)
	// Fetch downloads and verifies one. Its error is fit to show.
	Fetch func(ctx context.Context, found Status, progress func(bytes, total int64)) (string, error)
	// OnDisk is the newest verified installer already downloaded, if any.
	OnDisk func() (version, path string, ok bool)
	// Changed hears every change.
	Changed func(State)
}

// Service is the updater's one owner of state.
//
// An update downloads itself as soon as it turns up, so the first the user
// hears of one is that it is ready. Everything before that is silent: a
// background check or download that fails just waits for the next check. Only
// a check the user asked for answers, and it answers them directly.
type Service struct {
	opts Options

	mu       sync.Mutex
	state    State
	found    Status // the release state.Status is about
	path     string // its installer, once downloaded
	checkRun *checkRun
	download chan struct{} // closed when the running download ends
}

type checkRun struct {
	done   chan struct{}
	answer State // for whoever asked: may differ from the shared state
}

// NewService opens on an update a previous run downloaded, when there is one.
func NewService(opts Options) *Service {
	s := &Service{opts: opts, state: State{
		Status: StatusIdle, CurrentVersion: Normalize(opts.Current), CanInstall: opts.CanInstall,
	}}
	s.adopt(&s.state)
	return s
}

// State is where the updater stands.
func (s *Service) State() State {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.state
}

func (s *Service) patch(change func(*State)) State {
	s.mu.Lock()
	before := s.state
	change(&s.state)
	next := s.state
	s.mu.Unlock()
	if next != before && s.opts.Changed != nil {
		s.opts.Changed(next)
	}
	return next
}

// adopt puts st on the installer already on disk, if it is newer than this
// build: quitting before installing mustn't cost the download.
func (s *Service) adopt(st *State) bool {
	if s.opts.OnDisk == nil || !s.opts.CanInstall {
		return false
	}
	version, path, ok := s.opts.OnDisk()
	if !ok || Compare(version, st.CurrentVersion) <= 0 {
		return false
	}
	s.found = Status{Available: true, CurrentVersion: st.CurrentVersion, LatestVersion: version}
	s.path = path
	st.Status, st.LatestVersion = StatusReady, version
	st.Message, st.ErrorPhase = "", ""
	return true
}

// NoteUpdated has this launch say that it is the first one after an update.
func (s *Service) NoteUpdated() {
	s.patch(func(st *State) { st.Status, st.LatestVersion = StatusUpdated, st.CurrentVersion })
}

// Dismiss clears that once it was said.
func (s *Service) Dismiss() State {
	return s.patch(func(st *State) {
		if st.Status == StatusUpdated {
			st.Status, st.LatestVersion = StatusIdle, ""
		}
	})
}

// Check looks for something newer and starts fetching it. One asked for while
// another runs shares its answer. "Couldn't look" and "nothing new" are told
// to whoever asked and never stored, so they can't hide a ready update or
// show anything to someone who didn't ask. It reports whether it could look.
func (s *Service) Check(ctx context.Context) (State, bool) {
	s.mu.Lock()
	if run := s.checkRun; run != nil {
		s.mu.Unlock()
		select {
		case <-run.done:
			return run.answer, run.answer.ErrorPhase != PhaseCheck
		case <-ctx.Done():
			return s.State(), false
		}
	}
	// A download or an imminent restart owns the state.
	if s.download != nil || s.state.Status == StatusInstalling {
		st := s.state
		s.mu.Unlock()
		return st, true
	}
	run := &checkRun{done: make(chan struct{})}
	s.checkRun = run
	s.mu.Unlock()

	run.answer = s.look(ctx)
	s.mu.Lock()
	s.checkRun = nil
	s.mu.Unlock()
	close(run.done)
	return run.answer, run.answer.ErrorPhase != PhaseCheck
}

func (s *Service) look(ctx context.Context) State {
	s.patch(func(st *State) { st.Checking = true })
	found, err := s.opts.Look(ctx)
	now := time.Now().UnixMilli()
	fetch, answer := false, State{}
	shared := s.patch(func(st *State) {
		st.Checking = false
		switch {
		case st.Status == StatusInstalling:
			// An install that took over meanwhile owns the state now.
		case err != nil:
			// Nothing on screen changes for that; it is tried again.
		case !found.Available:
			st.LastCheckedAt = now
			// A ready update is still waiting, and "updated" not said yet.
			if st.Status == StatusReady || st.Status == StatusUpdated {
				return
			}
			*st = State{Status: StatusIdle, CurrentVersion: st.CurrentVersion, CanInstall: st.CanInstall, LastCheckedAt: now}
		default:
			// One already waiting doesn't end the search: something newer is
			// fetched in its place, so a restart always lands on the latest.
			waiting := s.path != "" && Compare(s.found.LatestVersion, found.LatestVersion) == 0
			s.found = found
			st.LastCheckedAt = now
			st.LatestVersion, st.ReleaseNotes, st.ReleaseURL = found.LatestVersion, found.ReleaseNotes, found.ReleaseURL
			st.Message, st.ErrorPhase = "", ""
			st.Status = StatusReady
			if !waiting {
				st.Status, st.Bytes, st.Total = StatusAvailable, 0, 0
				// A release whose installer isn't up yet is found again later.
				fetch = st.CanInstall && IsInstallerURL(found.DownloadURL)
			}
		}
	})
	answer = shared
	switch {
	case err != nil:
		answer.Status, answer.Message, answer.ErrorPhase = StatusError, checkError(err), PhaseCheck
	case shared.Status == StatusIdle || shared.Status == StatusUpdated:
		answer.Status = StatusUpToDate
	}
	if fetch {
		s.Download()
		answer = s.State()
	}
	return answer
}

func checkError(err error) string {
	var he httpError
	if errors.As(err, &he) {
		return "GitHub did not answer. Try again in a few minutes."
	}
	return "Could not reach GitHub. Check your network, then try again."
}

// Download fetches the release last found, unless one is on its way already.
func (s *Service) Download() {
	s.mu.Lock()
	found := s.found
	if s.download != nil || s.state.Status == StatusInstalling || !s.opts.CanInstall || !IsInstallerURL(found.DownloadURL) {
		s.mu.Unlock()
		return
	}
	done := make(chan struct{})
	s.download = done
	s.path = ""
	s.mu.Unlock()
	s.patch(func(st *State) {
		st.Status, st.Bytes, st.Total = StatusDownloading, 0, 0
		st.Message, st.ErrorPhase = "", ""
	})
	go func() {
		path, err := s.opts.Fetch(context.Background(), found, func(bytes, total int64) {
			s.patch(func(st *State) { st.Bytes, st.Total = bytes, total })
		})
		s.mu.Lock()
		s.download = nil
		if err == nil {
			s.path = path
		}
		s.mu.Unlock()
		s.patch(func(st *State) {
			if err == nil {
				st.Status, st.Bytes = StatusReady, st.Total
				return
			}
			// A failed fetch of something newer mustn't cost the update that
			// was already waiting; the next check tries the newer one again.
			if s.adopt(st) {
				return
			}
			st.Status, st.Message, st.ErrorPhase = StatusError, strings.TrimSpace(err.Error()), PhaseDownload
		})
		close(done)
	}()
}

// Ready is the update waiting to be installed.
func (s *Service) Ready() (version, path string, ok bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.state.Status != StatusReady || s.path == "" || !s.state.CanInstall {
		return "", "", false
	}
	return s.found.LatestVersion, s.path, true
}

// FetchNewer looks once more before an install, for up to wait: someone who
// sat on an update shouldn't install that, only to be offered the next one.
// Something newer is downloaded and takes its place. A look that fails or
// runs long leaves the one at hand.
func (s *Service) FetchNewer(wait time.Duration) {
	ctx, cancel := context.WithTimeout(context.Background(), wait)
	s.Check(ctx)
	cancel()
	s.mu.Lock()
	running := s.download
	s.mu.Unlock()
	if running != nil {
		<-running
	}
}

// BeginInstall claims the restart. False when there is nothing to install or
// one is under way: a second would race it for the bundle.
func (s *Service) BeginInstall() (version, path string, ok bool) {
	version, path, ok = s.Ready()
	if !ok {
		return "", "", false
	}
	began := false
	s.patch(func(st *State) {
		if st.Status == StatusReady {
			st.Status, began = StatusInstalling, true
		}
	})
	return version, path, began
}

// CancelInstall puts the update back on offer after an install that couldn't
// start.
func (s *Service) CancelInstall() {
	s.patch(func(st *State) {
		if st.Status == StatusInstalling {
			st.Status = StatusReady
		}
	})
}
