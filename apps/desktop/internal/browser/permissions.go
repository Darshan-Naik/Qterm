package browser

import (
	"encoding/json"
	"os"
	"path/filepath"
	"slices"
	"sync"
	"time"

	"github.com/google/uuid"
)

// What a page may use of the user's room. The camera and microphone are the
// user's call: the tab that asked shows a bar, and an answer can be kept for
// that site. Everything else WebKit settles itself.

// SitePermission is something a page may ask the user for.
type SitePermission string

const (
	PermissionCamera     SitePermission = "camera"
	PermissionMicrophone SitePermission = "microphone"
)

const (
	permissionsFile = "browser-permissions.json"
	// permissionWait is how long a page waits on the user before the request
	// lapses as refused.
	permissionWait = 90 * time.Second
)

// PermissionRequest is a page waiting for the user's answer.
type PermissionRequest struct {
	ID          string           `json:"id"`
	TabID       string           `json:"tabId"`
	Origin      string           `json:"origin"`
	Permissions []SitePermission `json:"permissions"`
}

type permissionAsk struct {
	PermissionRequest
	settle func(allow bool)
	timer  *time.Timer
}

// Permissions keeps the user's answers per site and the requests waiting for
// one. Every request is settled exactly once.
type Permissions struct {
	mu      sync.Mutex
	path    string
	kept    map[string]map[SitePermission]bool
	pending map[string]*permissionAsk
	wait    time.Duration
	// Ask shows a request to the user.
	Ask func(PermissionRequest)
	// Settled says a request needs no answer any more.
	Settled func(PermissionRequest)
}

// NewPermissions loads the kept answers from dataDir.
func NewPermissions(dataDir string) *Permissions {
	p := &Permissions{
		path:    filepath.Join(dataDir, permissionsFile),
		kept:    map[string]map[SitePermission]bool{},
		pending: map[string]*permissionAsk{},
		wait:    permissionWait,
	}
	if raw, err := os.ReadFile(p.path); err == nil {
		_ = json.Unmarshal(raw, &p.kept)
	}
	return p
}

// Request settles what a page asked for: from a kept answer, or by asking.
func (p *Permissions) Request(tabID, origin string, wanted []SitePermission, settle func(allow bool)) {
	if origin == "" || len(wanted) == 0 {
		settle(false)
		return
	}
	p.mu.Lock()
	site := p.kept[origin]
	denied := slices.ContainsFunc(wanted, func(w SitePermission) bool { allow, known := site[w]; return known && !allow })
	allowed := !slices.ContainsFunc(wanted, func(w SitePermission) bool { return !site[w] })
	if denied || allowed || p.Ask == nil {
		p.mu.Unlock()
		settle(allowed)
		return
	}
	ask := &permissionAsk{
		PermissionRequest: PermissionRequest{ID: uuid.NewString(), TabID: tabID, Origin: origin, Permissions: wanted},
		settle:            settle,
	}
	ask.timer = time.AfterFunc(p.wait, func() { p.Answer(ask.ID, false, false) })
	p.pending[ask.ID] = ask
	p.mu.Unlock()
	p.Ask(ask.PermissionRequest)
}

// Answer settles a request, keeping the answer for the site when remember.
func (p *Permissions) Answer(id string, allow, remember bool) {
	p.mu.Lock()
	ask := p.pending[id]
	if ask == nil {
		p.mu.Unlock()
		return
	}
	delete(p.pending, id)
	if remember {
		if p.kept[ask.Origin] == nil {
			p.kept[ask.Origin] = map[SitePermission]bool{}
		}
		for _, w := range ask.Permissions {
			p.kept[ask.Origin][w] = allow
		}
		p.saveLocked()
	}
	p.mu.Unlock()
	ask.timer.Stop()
	ask.settle(allow)
	if p.Settled != nil {
		p.Settled(ask.PermissionRequest)
	}
}

// Forget refuses what a closed tab was still waiting for.
func (p *Permissions) Forget(tabID string) {
	p.mu.Lock()
	var ids []string
	for id, ask := range p.pending {
		if ask.TabID == tabID {
			ids = append(ids, id)
		}
	}
	p.mu.Unlock()
	for _, id := range ids {
		p.Answer(id, false, false)
	}
}

// Has reports whether an answer is kept for a site.
func (p *Permissions) Has(origin string) bool {
	p.mu.Lock()
	defer p.mu.Unlock()
	return len(p.kept[origin]) > 0
}

// Reset drops the answers kept for a site, so it asks again.
func (p *Permissions) Reset(origin string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if _, ok := p.kept[origin]; ok {
		delete(p.kept, origin)
		p.saveLocked()
	}
}

func (p *Permissions) saveLocked() {
	raw, err := json.MarshalIndent(p.kept, "", "  ")
	if err != nil {
		return
	}
	tmp := p.path + ".tmp"
	if os.WriteFile(tmp, raw, 0o600) == nil {
		_ = os.Rename(tmp, p.path)
	}
}
