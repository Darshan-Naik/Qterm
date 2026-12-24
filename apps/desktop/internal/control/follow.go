package control

import "sync"

// FollowRegistry tracks which sessions each caller is watching.
// Bot callers also persist FollowedSessionIDs via the Host.
type FollowRegistry struct {
	mu       sync.Mutex
	byCaller map[string]map[string]struct{}
}

// NewFollowRegistry builds an empty registry.
func NewFollowRegistry() *FollowRegistry {
	return &FollowRegistry{byCaller: make(map[string]map[string]struct{})}
}

// Follow records that caller watches sessionID.
func (r *FollowRegistry) Follow(caller, sessionID string) {
	if r == nil || caller == "" || sessionID == "" {
		return
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	set, ok := r.byCaller[caller]
	if !ok {
		set = make(map[string]struct{})
		r.byCaller[caller] = set
	}
	set[sessionID] = struct{}{}
}

// Unfollow stops watching sessionID for caller.
func (r *FollowRegistry) Unfollow(caller, sessionID string) {
	if r == nil || caller == "" || sessionID == "" {
		return
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	set := r.byCaller[caller]
	if set == nil {
		return
	}
	delete(set, sessionID)
	if len(set) == 0 {
		delete(r.byCaller, caller)
	}
}

// List returns session ids caller is following (sorted for stability).
func (r *FollowRegistry) List(caller string) []string {
	if r == nil || caller == "" {
		return nil
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	set := r.byCaller[caller]
	if len(set) == 0 {
		return nil
	}
	out := make([]string, 0, len(set))
	for id := range set {
		out = append(out, id)
	}
	// Insertion order is random; keep deterministic for agents.
	for i := 0; i < len(out); i++ {
		for j := i + 1; j < len(out); j++ {
			if out[j] < out[i] {
				out[i], out[j] = out[j], out[i]
			}
		}
	}
	return out
}

// Following reports whether caller watches sessionID.
func (r *FollowRegistry) Following(caller, sessionID string) bool {
	if r == nil {
		return false
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	set := r.byCaller[caller]
	if set == nil {
		return false
	}
	_, ok := set[sessionID]
	return ok
}
