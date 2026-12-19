package agentupdate

import (
	"sync"
	"time"

	"qterm/internal/agentcli/core"
)

// Agent plugins: whether an installed plugin has a newer version, and, when
// the user opts in, background upkeep that refreshes marketplace catalogs and
// installs those versions. The check costs a git fetch per marketplace, so
// answers are kept a few minutes and callers share one in flight.

const (
	pluginCheckTTL       = 5 * time.Minute
	pluginPassFirstDelay = 90 * time.Second
	pluginPassInterval   = 6 * time.Hour
	pluginKickDelay      = 3 * time.Second
)

// PluginsAutoUpdated reports what one background pass installed.
type PluginsAutoUpdated struct {
	AdapterID   string   `json:"adapterId"`
	DisplayName string   `json:"displayName"`
	Plugins     []string `json:"plugins"`
}

// PluginHost is what plugin upkeep needs from the app.
type PluginHost struct {
	Adapters func() []core.Adapter
	// Usable reports whether the provider is on and its CLI connected.
	Usable func(id string) bool
	// Settings are the two background switches.
	Settings     func() (refreshMarketplaces, updatePlugins bool)
	UpdatePlugin func(adapterID, ref string) error
	Emit         func([]PluginsAutoUpdated)
}

type pluginCheck struct {
	at    time.Time
	infos []core.PluginUpdate
	err   error
	wait  chan struct{}
	gen   int
}

// Plugins checks and keeps agent plugins current.
type Plugins struct {
	host PluginHost

	mu     sync.Mutex
	checks map[string]*pluginCheck
	gens   map[string]int

	passMu  sync.Mutex
	kick    chan struct{}
	stop    chan struct{}
	stopped sync.Once
}

// NewPlugins returns plugin upkeep for host; Start begins its schedule.
func NewPlugins(host PluginHost) *Plugins {
	return &Plugins{host: host, checks: map[string]*pluginCheck{}, gens: map[string]int{}, kick: make(chan struct{}, 1), stop: make(chan struct{})}
}

func (p *Plugins) checker(id string) (core.PluginUpdateChecker, core.Adapter, bool) {
	for _, a := range p.host.Adapters() {
		if a.ID() == id {
			c, ok := a.(core.PluginUpdateChecker)
			return c, a, ok
		}
	}
	return nil, nil, false
}

// Supported reports whether id can check its plugins for updates.
func (p *Plugins) Supported(id string) bool {
	_, _, ok := p.checker(id)
	return ok
}

// Check returns id's plugin updates, from the last few minutes unless fresh.
func (p *Plugins) Check(id string, fresh bool) ([]core.PluginUpdate, error) {
	c, _, ok := p.checker(id)
	if !ok {
		return nil, core.ErrToolsUnsupported
	}
	p.mu.Lock()
	if cur := p.checks[id]; cur != nil {
		if cur.wait != nil {
			wait := cur.wait
			p.mu.Unlock()
			<-wait
			return p.Check(id, false)
		}
		if !fresh && time.Since(cur.at) < pluginCheckTTL {
			infos, err := cur.infos, cur.err
			p.mu.Unlock()
			return infos, err
		}
	}
	gen := p.gens[id]
	run := &pluginCheck{wait: make(chan struct{}), gen: gen}
	p.checks[id] = run
	p.mu.Unlock()

	infos, err := c.CheckPluginUpdates()
	if infos == nil {
		infos = []core.PluginUpdate{}
	}

	p.mu.Lock()
	run.infos, run.err, run.at = infos, err, time.Now()
	close(run.wait)
	run.wait = nil
	// An install or update landed while this ran: its answer is already old.
	if p.gens[id] != gen && p.checks[id] == run {
		delete(p.checks, id)
	}
	p.mu.Unlock()
	return infos, err
}

// Bust drops id's cached answer after its plugins changed.
func (p *Plugins) Bust(id string) {
	p.mu.Lock()
	p.gens[id]++
	if cur := p.checks[id]; cur != nil && cur.wait == nil {
		delete(p.checks, id)
	}
	p.mu.Unlock()
}

// Start runs a pass after launch and every few hours.
func (p *Plugins) Start() {
	go func() {
		timer := time.NewTimer(pluginPassFirstDelay)
		defer timer.Stop()
		for {
			select {
			case <-p.stop:
				return
			case <-p.kick:
				if !timer.Stop() {
					select {
					case <-timer.C:
					default:
					}
				}
				timer.Reset(pluginKickDelay)
			case <-timer.C:
				p.Pass()
				timer.Reset(pluginPassInterval)
			}
		}
	}()
}

// Kick runs a pass soon, after the switches change.
func (p *Plugins) Kick() {
	select {
	case p.kick <- struct{}{}:
	default:
	}
}

// Stop ends the schedule.
func (p *Plugins) Stop() { p.stopped.Do(func() { close(p.stop) }) }

// Pass refreshes marketplaces and installs plugin updates for every usable
// provider, as the switches allow. One provider failing doesn't stop the rest.
func (p *Plugins) Pass() {
	if !p.passMu.TryLock() {
		return
	}
	defer p.passMu.Unlock()
	refresh, update := p.host.Settings()
	if !refresh && !update {
		return
	}
	var results []PluginsAutoUpdated
	for _, a := range p.host.Adapters() {
		// Asked per provider: a pass can take minutes.
		if !p.host.Usable(a.ID()) {
			continue
		}
		if r, ok := a.(core.MarketplaceRefresher); ok && refresh {
			if r.RefreshMarketplaces() == nil {
				p.Bust(a.ID())
			}
		}
		if !update {
			continue
		}
		infos, err := p.Check(a.ID(), false)
		if err != nil {
			continue
		}
		var updated []string
		for _, info := range infos {
			// The same bar as the row's badge: a version that can't be named isn't installed.
			if !info.UpdateAvailable || info.LatestVersion == "" {
				continue
			}
			if p.host.UpdatePlugin(a.ID(), info.Ref) == nil {
				updated = append(updated, info.Ref)
			}
		}
		if len(updated) > 0 {
			p.Bust(a.ID())
			results = append(results, PluginsAutoUpdated{AdapterID: a.ID(), DisplayName: a.Name(), Plugins: updated})
		}
	}
	if len(results) > 0 && p.host.Emit != nil {
		p.host.Emit(results)
	}
}
