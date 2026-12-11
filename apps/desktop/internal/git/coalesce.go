package git

import "sync"

// Coalesce in-flight status/snapshot reads so overlapping pollers share one
// git status instead of stacking subprocesses on the same repo.

var (
	statusMu    sync.Mutex
	statusIn    = map[string]*coalesceSlot[Status]{}
	snapshotMu  sync.Mutex
	snapshotIn  = map[string]*coalesceSlot[Snapshot]{}
)

type coalesceSlot[T any] struct {
	ready chan struct{}
	value T
}

func Probe(path string) Status {
	key := path
	if key == "" {
		return Status{}
	}
	statusMu.Lock()
	if slot, ok := statusIn[key]; ok {
		statusMu.Unlock()
		<-slot.ready
		return slot.value
	}
	slot := &coalesceSlot[Status]{ready: make(chan struct{})}
	statusIn[key] = slot
	statusMu.Unlock()

	slot.value = probeNow(path)

	statusMu.Lock()
	delete(statusIn, key)
	statusMu.Unlock()
	close(slot.ready)
	return slot.value
}

func LoadSnapshot(path string) Snapshot {
	key := path
	if key == "" {
		return Snapshot{Files: []File{}}
	}
	snapshotMu.Lock()
	if slot, ok := snapshotIn[key]; ok {
		snapshotMu.Unlock()
		<-slot.ready
		return slot.value
	}
	slot := &coalesceSlot[Snapshot]{ready: make(chan struct{})}
	snapshotIn[key] = slot
	snapshotMu.Unlock()

	slot.value = loadSnapshotNow(path)

	snapshotMu.Lock()
	delete(snapshotIn, key)
	snapshotMu.Unlock()
	close(slot.ready)
	return slot.value
}

func probeNow(path string) Status {
	st, _, _ := inspect(path)
	return st
}

func loadSnapshotNow(path string) Snapshot {
	st, br, files := inspect(path)
	if files == nil {
		files = []File{}
	}
	snap := Snapshot{
		Status:     st,
		Upstream:   br.Upstream,
		InProgress: "",
		Files:      files,
	}
	if st.IsRepo {
		snap.InProgress = inProgress(st.Path)
		stashes := ListStashes(st.Path)
		snap.StashCount = len(stashes)
	}
	return snap
}
