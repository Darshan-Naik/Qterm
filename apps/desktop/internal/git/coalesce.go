package git

import (
	"strings"
	"sync"
	"sync/atomic"
)

// Coalesce in-flight status/snapshot reads so overlapping pollers share one
// git status instead of stacking subprocesses on the same repo.

var (
	statusMu   sync.Mutex
	statusIn   = map[string]*coalesceSlot[Status]{}
	snapshotMu sync.Mutex
	snapshotIn = map[string]*coalesceSlot[Snapshot]{}
)

type coalesceSlot[T any] struct {
	ready chan struct{}
	value T
	gen   uint64
}

// readGen moves on with every git mutation. A read started before the latest
// mutation is not joined: it may predate a commit or checkout.
var readGen atomic.Uint64

func retireInflightReads() { readGen.Add(1) }

func Probe(path string) Status {
	key := path
	if key == "" {
		return Status{}
	}
	gen := readGen.Load()
	statusMu.Lock()
	if slot, ok := statusIn[key]; ok && slot.gen == gen {
		statusMu.Unlock()
		<-slot.ready
		return slot.value
	}
	slot := &coalesceSlot[Status]{ready: make(chan struct{}), gen: gen}
	statusIn[key] = slot
	statusMu.Unlock()

	slot.value = probeNow(path)

	statusMu.Lock()
	if statusIn[key] == slot {
		delete(statusIn, key)
	}
	statusMu.Unlock()
	close(slot.ready)
	return slot.value
}

func LoadSnapshot(path string) Snapshot {
	key := path
	if key == "" {
		return Snapshot{Files: []File{}}
	}
	gen := readGen.Load()
	snapshotMu.Lock()
	if slot, ok := snapshotIn[key]; ok && slot.gen == gen {
		snapshotMu.Unlock()
		<-slot.ready
		return slot.value
	}
	slot := &coalesceSlot[Snapshot]{ready: make(chan struct{}), gen: gen}
	snapshotIn[key] = slot
	snapshotMu.Unlock()

	slot.value = loadSnapshotNow(path)

	snapshotMu.Lock()
	if snapshotIn[key] == slot {
		delete(snapshotIn, key)
	}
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
		snap.HasRemote = br.Upstream != "" || hasOrigin(st.Path)
		if head, _, err := runRead(st.Path, timeoutQuick, "rev-parse", "--verify", "--quiet", "HEAD"); err == nil {
			snap.Head = strings.TrimSpace(head)
		}
		stashes := ListStashes(st.Path)
		snap.StashCount = len(stashes)
	}
	return snap
}
