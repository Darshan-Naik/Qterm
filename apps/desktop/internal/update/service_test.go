package update

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"
)

// fakeReleases stands in for GitHub and the disk.
type fakeReleases struct {
	mu      sync.Mutex
	latest  string
	lookErr error
	getErr  error
	hold    chan struct{} // a download waits for it, when set
	looks   int
	fetched []string
	onDisk  string
	told    []State
}

func (f *fakeReleases) set(change func()) {
	f.mu.Lock()
	defer f.mu.Unlock()
	change()
}

func (f *fakeReleases) service(current string, canInstall bool) *Service {
	return NewService(Options{
		Current: current, CanInstall: canInstall,
		Look: func(context.Context) (Status, error) {
			f.mu.Lock()
			defer f.mu.Unlock()
			f.looks++
			if f.lookErr != nil {
				return Status{}, f.lookErr
			}
			return Status{Available: Compare(f.latest, current) > 0, LatestVersion: f.latest, DownloadURL: "https://x/" + f.latest + ".dmg"}, nil
		},
		Fetch: func(_ context.Context, found Status, progress func(int64, int64)) (string, error) {
			f.mu.Lock()
			hold := f.hold
			f.fetched = append(f.fetched, found.LatestVersion)
			f.mu.Unlock()
			progress(5, 10)
			if hold != nil {
				<-hold
			}
			f.mu.Lock()
			defer f.mu.Unlock()
			if f.getErr != nil {
				return "", f.getErr
			}
			f.onDisk = found.LatestVersion
			return "/tmp/" + found.LatestVersion, nil
		},
		OnDisk: func() (string, string, bool) {
			f.mu.Lock()
			defer f.mu.Unlock()
			return f.onDisk, "/tmp/" + f.onDisk, f.onDisk != ""
		},
		Changed: func(st State) { f.set(func() { f.told = append(f.told, st) }) },
	})
}

func check(s *Service) State {
	st, _ := s.Check(context.Background())
	return st
}

func waitFor(t *testing.T, s *Service, status string) State {
	t.Helper()
	for deadline := time.Now().Add(2 * time.Second); time.Now().Before(deadline); time.Sleep(time.Millisecond) {
		if st := s.State(); st.Status == status {
			return st
		}
	}
	t.Fatalf("never got to %s: %+v", status, s.State())
	return State{}
}

func TestAnUpdateFetchesItselfAndIsReady(t *testing.T) {
	f := &fakeReleases{latest: "2.0.0", hold: make(chan struct{})}
	s := f.service("1.0.0", true)
	if st := check(s); st.Status != StatusDownloading || st.LatestVersion != "2.0.0" {
		t.Fatalf("answer %+v", st)
	}
	if _, _, ok := s.Ready(); ok {
		t.Fatal("ready before it is here")
	}
	// Asking again joins the download rather than starting another.
	check(s)
	close(f.hold)
	waitFor(t, s, StatusReady)
	if v, path, ok := s.Ready(); !ok || v != "2.0.0" || path != "/tmp/2.0.0" || len(f.fetched) != 1 {
		t.Fatalf("%s %s %v, fetched %v", v, path, ok, f.fetched)
	}
	// Nothing newer: the answer is the one waiting, and it stays.
	if st := check(s); st.Status != StatusReady || len(f.fetched) != 1 {
		t.Fatalf("%+v, fetched %v", st, f.fetched)
	}
}

func TestAnswersAreForWhoeverAskedAlone(t *testing.T) {
	f := &fakeReleases{latest: "1.0.0"}
	s := f.service("1.0.0", true)
	if st := check(s); st.Status != StatusUpToDate || s.State().Status != StatusIdle || s.State().LastCheckedAt == 0 {
		t.Fatalf("answer %+v, state %+v", st, s.State())
	}
	f.set(func() { f.lookErr = errors.New("offline") })
	st, looked := s.Check(context.Background())
	if looked || st.Status != StatusError || st.ErrorPhase != PhaseCheck || st.Message == "" {
		t.Fatalf("answer %+v", st)
	}
	for _, told := range f.told {
		if told.Status != StatusIdle || told.Message != "" {
			t.Fatalf("everyone was told %+v", told)
		}
	}
}

func TestAFailedLookLeavesAReadyUpdateAlone(t *testing.T) {
	f := &fakeReleases{latest: "2.0.0"}
	s := f.service("1.0.0", true)
	check(s)
	waitFor(t, s, StatusReady)
	f.set(func() { f.lookErr = errors.New("offline") })
	check(s)
	if s.State().Status != StatusReady {
		t.Fatalf("%+v", s.State())
	}
}

func TestSomethingNewerTakesTheWaitingOnesPlace(t *testing.T) {
	f := &fakeReleases{latest: "2.0.0"}
	s := f.service("1.0.0", true)
	check(s)
	waitFor(t, s, StatusReady)
	f.set(func() { f.latest = "3.0.0" })
	s.FetchNewer(time.Second)
	if v, _, ok := s.Ready(); !ok || v != "3.0.0" {
		t.Fatalf("would install %s %v", v, ok)
	}
	// One that can't be fetched doesn't cost the one at hand.
	f.set(func() { f.latest, f.getErr = "4.0.0", errors.New("The download was interrupted.") })
	s.FetchNewer(time.Second)
	if v, path, ok := s.Ready(); !ok || v != "3.0.0" || path != "/tmp/3.0.0" || s.State().LatestVersion != "3.0.0" {
		t.Fatalf("would install %s %s %v, %+v", v, path, ok, s.State())
	}
}

func TestAFailedDownloadSaysWhyAndCanBeTriedAgain(t *testing.T) {
	f := &fakeReleases{latest: "2.0.0", getErr: errors.New("The download was interrupted.")}
	s := f.service("1.0.0", true)
	check(s)
	if st := waitFor(t, s, StatusError); st.ErrorPhase != PhaseDownload || st.Message != "The download was interrupted." {
		t.Fatalf("%+v", st)
	}
	f.set(func() { f.getErr = nil })
	s.Download()
	if st := waitFor(t, s, StatusReady); st.Message != "" {
		t.Fatalf("%+v", st)
	}
}

func TestLaunchOpensOnWhatWasDownloaded(t *testing.T) {
	f := &fakeReleases{onDisk: "2.0.0"}
	if v, _, ok := f.service("1.0.0", true).Ready(); !ok || v != "2.0.0" {
		t.Fatalf("got %s %v", v, ok)
	}
	if _, _, ok := f.service("2.0.0", true).Ready(); ok {
		t.Fatal("offered the version that is running")
	}
}

func TestADevBuildFindsAndNeverFetches(t *testing.T) {
	f := &fakeReleases{latest: "2.0.0", onDisk: "2.0.0"}
	s := f.service("1.0.0", false)
	if st := check(s); st.Status != StatusAvailable || len(f.fetched) != 0 {
		t.Fatalf("%+v, fetched %v", st, f.fetched)
	}
}

func TestOneInstallAtATime(t *testing.T) {
	f := &fakeReleases{latest: "2.0.0"}
	s := f.service("1.0.0", true)
	if _, _, ok := s.BeginInstall(); ok {
		t.Fatal("nothing to install")
	}
	check(s)
	waitFor(t, s, StatusReady)
	if _, _, ok := s.BeginInstall(); !ok {
		t.Fatal("refused")
	}
	if _, _, ok := s.BeginInstall(); ok {
		t.Fatal("a second would race the first")
	}
	looks := f.looks
	if check(s); f.looks != looks || s.State().Status != StatusInstalling {
		t.Fatal("a check took the state from the install")
	}
	s.CancelInstall()
	if _, _, ok := s.Ready(); !ok {
		t.Fatal("no longer on offer")
	}
}

func TestUpdatedIsSaidOnce(t *testing.T) {
	f := &fakeReleases{latest: "2.0.0"}
	s := f.service("2.0.0", true)
	s.NoteUpdated()
	check(s)
	if st := s.State(); st.Status != StatusUpdated || st.LatestVersion != "2.0.0" {
		t.Fatalf("a check erased it: %+v", st)
	}
	if st := s.Dismiss(); st.Status != StatusIdle {
		t.Fatalf("%+v", st)
	}
}
