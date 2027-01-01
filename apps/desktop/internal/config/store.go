package config

import (
	"encoding/json"
	"errors"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"qterm/internal/appmode"
	"qterm/internal/fsx"
)

const fileName = "config.json"

type Store struct {
	mu       sync.RWMutex
	writeMu  sync.Mutex
	path     string
	cfg      AppConfig
	version  atomic.Uint64
	saveCh   chan struct{}
	stopCh   chan struct{}
	stopOnce sync.Once
	wg       sync.WaitGroup
	stopped  bool
	// onUpdate runs after every Update, outside the lock.
	onUpdate func()
	// left is what this version can't read of the file, saved back as it was
	// (see migrate).
	left map[string]json.RawMessage
}

// Version returns a monotonically increasing revision incremented on Load and Update.
func (s *Store) Version() uint64 {
	return s.version.Load()
}

func DefaultConfig() AppConfig {
	open := true
	return AppConfig{
		Projects:          []ProjectMeta{},
		Sessions:          []SessionMeta{},
		Layouts:           LayoutStore{},
		ActiveScope:       DefaultScope,
		Theme:             DefaultTheme,
		Shell:             "",
		FontSize:          DefaultFontSize,
		DefaultIDE:        DefaultIDE,
		SidebarOpen:       &open,
		SidebarWidth:      DefaultSidebarWidth,
		UiZoom:            DefaultUiZoom,
		CollapsedProjects: map[string]bool{},
		AgentCLIs:         map[string]string{},
		DisabledProviders: map[string]bool{},
		DataVersion:       len(migrations),
	}
}

// NewTestStore builds an isolated config store at path for unit tests.
func NewTestStore(path string) *Store {
	s := &Store{
		path:   path,
		cfg:    DefaultConfig(),
		saveCh: make(chan struct{}, 1),
		stopCh: make(chan struct{}),
	}
	s.startPersistLoop()
	return s
}

// DataDir is where the app keeps its own files, created if missing.
// Prod: ~/Library/Application Support/q-term. Dev has its own, so a dev build
// never touches real sessions.
func DataDir() (string, error) {
	dir, err := os.UserConfigDir()
	if err != nil {
		return "", err
	}
	base := filepath.Join(dir, appmode.DataDir)
	if err := os.MkdirAll(base, 0o755); err != nil {
		return "", err
	}
	return base, nil
}

func NewStore() (*Store, error) {
	base, err := DataDir()
	if err != nil {
		return nil, err
	}
	path := filepath.Join(base, fileName)
	s := &Store{
		path:   path,
		cfg:    DefaultConfig(),
		saveCh: make(chan struct{}, 1),
		stopCh: make(chan struct{}),
	}
	_ = s.Load()
	// Persist migrations (legacy quick/home → _default) if any.
	_ = s.SaveNow()
	s.startPersistLoop()
	return s, nil
}

// ReadFrom reads the config saved in another data folder, as this version has it.
func ReadFrom(dataDir string) (AppConfig, error) {
	s := &Store{path: filepath.Join(dataDir, fileName), cfg: DefaultConfig()}
	if _, err := os.Stat(s.path); err != nil {
		return AppConfig{}, err
	}
	err := s.Load()
	return s.cfg, err
}

func (s *Store) startPersistLoop() {
	s.wg.Add(1)
	go func() {
		defer s.wg.Done()
		s.persistLoop()
	}()
}

func (s *Store) Path() string {
	return s.path
}

func (s *Store) DataDir() string {
	return filepath.Dir(s.path)
}

func (s *Store) HooksDir() string {
	dir := filepath.Join(s.DataDir(), "hooks")
	_ = os.MkdirAll(dir, 0o755)
	return dir
}

func unreadablePath(path string) string {
	return strings.TrimSuffix(path, ".json") + ".unreadable.json"
}

func (s *Store) Load() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	data, err := os.ReadFile(s.path)
	if err != nil {
		if os.IsNotExist(err) {
			return nil
		}
		return err
	}
	data, left := migrate(data, s.path, migrations)
	var cfg AppConfig
	if err := json.Unmarshal(data, &cfg); err != nil {
		// The launch saves defaults over a file it can't read, so what was in
		// it is kept beside it first.
		return errors.Join(err, os.WriteFile(unreadablePath(s.path), data, 0o600))
	}
	if cfg.Layouts == nil {
		cfg.Layouts = LayoutStore{}
	}
	if cfg.Theme == "" {
		cfg.Theme = DefaultTheme
	}
	if cfg.FontSize == 0 {
		cfg.FontSize = DefaultFontSize
	}
	if cfg.ActiveScope == "" {
		cfg.ActiveScope = DefaultScope
	}
	if cfg.SidebarWidth <= 0 {
		cfg.SidebarWidth = DefaultSidebarWidth
	}
	if cfg.UiZoom <= 0 {
		cfg.UiZoom = DefaultUiZoom
	}
	if cfg.SidebarOpen == nil {
		open := true
		cfg.SidebarOpen = &open
	}
	if cfg.CollapsedProjects == nil {
		cfg.CollapsedProjects = map[string]bool{}
	}
	// Migrate legacy "quick"/"home" unbound ids to empty projectId.
	for i := range cfg.Sessions {
		if cfg.Sessions[i].ProjectID == "quick" || cfg.Sessions[i].ProjectID == "home" {
			cfg.Sessions[i].ProjectID = ""
		}
	}
	if layout, ok := cfg.Layouts["quick"]; ok {
		cfg.Layouts[DefaultScope] = layout
		delete(cfg.Layouts, "quick")
	}
	if layout, ok := cfg.Layouts["home"]; ok {
		if _, exists := cfg.Layouts[DefaultScope]; !exists {
			cfg.Layouts[DefaultScope] = layout
		}
		delete(cfg.Layouts, "home")
	}
	if cfg.ActiveScope == "quick" || cfg.ActiveScope == "home" {
		cfg.ActiveScope = DefaultScope
	}
	if cfg.Sessions == nil {
		cfg.Sessions = []SessionMeta{}
	}
	if cfg.Projects == nil {
		cfg.Projects = []ProjectMeta{}
	}
	if cfg.Groups == nil {
		cfg.Groups = []ProjectGroup{}
	}
	if cfg.AgentCLIs == nil {
		cfg.AgentCLIs = map[string]string{}
	}
	if cfg.DisabledProviders == nil {
		cfg.DisabledProviders = map[string]bool{}
	}
	cfg.Snippets = SanitizeSnippets(cfg.Snippets)
	if cfg.hasPriorUse() {
		cfg.SetupComplete = true
	}
	normalizeOrchestrators(&cfg)
	s.cfg, s.left = cfg, left
	s.version.Add(1)
	return nil
}

func normalizeOrchestrators(cfg *AppConfig) {
	if len(cfg.Orchestrators) == 0 && len(cfg.LegacyTasks) > 0 {
		cfg.Orchestrators = append([]OrchestratorMeta(nil), cfg.LegacyTasks...)
	}
	if len(cfg.OrchestratorMembers) == 0 && len(cfg.LegacyTaskMembers) > 0 {
		cfg.OrchestratorMembers = append([]OrchestratorMemberMeta(nil), cfg.LegacyTaskMembers...)
	}
	for i := range cfg.OrchestratorMembers {
		if cfg.OrchestratorMembers[i].OrchestratorID == "" && cfg.OrchestratorMembers[i].LegacyTaskID != "" {
			cfg.OrchestratorMembers[i].OrchestratorID = cfg.OrchestratorMembers[i].LegacyTaskID
		}
		cfg.OrchestratorMembers[i].LegacyTaskID = ""
		if cfg.OrchestratorMembers[i].Role == "worker" {
			cfg.OrchestratorMembers[i].Role = "member"
		}
		if cfg.OrchestratorMembers[i].State == "" {
			cfg.OrchestratorMembers[i].State = "active"
		}
	}
	for i := range cfg.Orchestrators {
		if cfg.Orchestrators[i].Status == "" {
			cfg.Orchestrators[i].Status = "active"
		}
		if cfg.Orchestrators[i].ApprovalMode == "" {
			cfg.Orchestrators[i].ApprovalMode = "autonomous"
		}
	}
	cfg.LegacyTasks = nil
	cfg.LegacyTaskMembers = nil
}

func (s *Store) SaveNow() error {
	s.writeMu.Lock()
	defer s.writeMu.Unlock()

	s.mu.Lock()
	normalizeOrchestrators(&s.cfg)
	data, err := json.MarshalIndent(s.cfg, "", "  ")
	path, left := s.path, s.left
	s.mu.Unlock()
	if err == nil && len(left) > 0 {
		data, err = withLeft(data, left)
	}
	if err != nil {
		return err
	}
	return fsx.WriteFileAtomic(path, data, 0o644)
}

// Save schedules a debounced flush (non-blocking). Prefer this on hot paths.
func (s *Store) Save() error {
	s.scheduleSave()
	return nil
}

func (s *Store) scheduleSave() {
	select {
	case s.saveCh <- struct{}{}:
	default:
	}
}

func (s *Store) persistLoop() {
	for {
		select {
		case <-s.stopCh:
			return
		case <-s.saveCh:
		}
		// Coalesce rapid Updates (sidebar drag end + theme + layout…).
		timer := time.NewTimer(250 * time.Millisecond)
		select {
		case <-s.stopCh:
			timer.Stop()
			return
		case <-timer.C:
		}
	drain:
		for {
			select {
			case <-s.saveCh:
			default:
				break drain
			}
		}
		s.mu.RLock()
		stopped := s.stopped
		s.mu.RUnlock()
		if stopped {
			return
		}
		_ = s.SaveNow()
	}
}

func (s *Store) Get() AppConfig {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return cloneConfig(s.cfg)
}

func (s *Store) Update(fn func(cfg *AppConfig)) error {
	var hook func()
	func() {
		s.mu.Lock()
		defer s.mu.Unlock()
		fn(&s.cfg)
		s.version.Add(1)
		hook = s.onUpdate
	}()
	s.scheduleSave()
	if hook != nil {
		hook()
	}
	return nil
}

// SetOnUpdate registers fn to run after every Update. It must not block:
// Update is on hot paths.
func (s *Store) SetOnUpdate(fn func()) {
	s.mu.Lock()
	s.onUpdate = fn
	s.mu.Unlock()
}

// Close flushes pending writes and stops the background persist loop. Call on app shutdown.
func (s *Store) Close() {
	s.stopOnce.Do(func() {
		s.mu.Lock()
		s.stopped = true
		s.mu.Unlock()
		if s.stopCh != nil {
			close(s.stopCh)
		}
		s.wg.Wait()
	})
	_ = s.SaveNow()
}

func cloneBoolPtr(p *bool) *bool {
	if p == nil {
		return nil
	}
	v := *p
	return &v
}

func cloneIntPtr(p *int) *int {
	if p == nil {
		return nil
	}
	v := *p
	return &v
}

func cloneInt64Ptr(p *int64) *int64 {
	if p == nil {
		return nil
	}
	v := *p
	return &v
}

func cloneKeyChordPtr(c *KeyChord) *KeyChord {
	if c == nil {
		return nil
	}
	cp := *c
	cp.Codes = slices.Clone(c.Codes)
	return &cp
}

func cloneSplitNode(n SplitNode) SplitNode {
	n.Tabs = slices.Clone(n.Tabs)
	if len(n.Children) > 0 {
		kids := make([]SplitNode, len(n.Children))
		for i, child := range n.Children {
			kids[i] = cloneSplitNode(child)
		}
		n.Children = kids
	}
	return n
}

func cloneSessionMeta(s SessionMeta) SessionMeta {
	s.RewoundFrom = slices.Clone(s.RewoundFrom)
	s.EarlierConversations = slices.Clone(s.EarlierConversations)
	if s.Chat != nil {
		c := *s.Chat
		s.Chat = &c
	}
	if s.BotRun != nil {
		r := *s.BotRun
		s.BotRun = &r
	}
	if s.Delegated != nil {
		d := *s.Delegated
		s.Delegated = &d
	}
	if s.LimitResume != nil {
		l := *s.LimitResume
		s.LimitResume = &l
	}
	return s
}

func cloneConfig(cfg AppConfig) AppConfig {
	cfg.Projects = slices.Clone(cfg.Projects)
	cfg.Groups = slices.Clone(cfg.Groups)
	if cfg.Sessions != nil {
		sessions := make([]SessionMeta, len(cfg.Sessions))
		for i, sess := range cfg.Sessions {
			sessions[i] = cloneSessionMeta(sess)
		}
		cfg.Sessions = sessions
	}
	if cfg.Layouts != nil {
		layouts := make(LayoutStore, len(cfg.Layouts))
		for k, v := range cfg.Layouts {
			layouts[k] = cloneSplitNode(v)
		}
		cfg.Layouts = layouts
	}
	cfg.SidebarOpen = cloneBoolPtr(cfg.SidebarOpen)
	cfg.CollapsedProjects = maps.Clone(cfg.CollapsedProjects)
	cfg.SidebarFooter = slices.Clone(cfg.SidebarFooter)
	if cfg.BarLayout != nil {
		bl := &BarLayout{
			Hidden: slices.Clone(cfg.BarLayout.Hidden),
		}
		if cfg.BarLayout.Areas != nil {
			bl.Areas = make(map[string][]string, len(cfg.BarLayout.Areas))
			for k, v := range cfg.BarLayout.Areas {
				bl.Areas[k] = slices.Clone(v)
			}
		}
		cfg.BarLayout = bl
	}
	cfg.AgentCLIs = maps.Clone(cfg.AgentCLIs)
	cfg.DisabledProviders = maps.Clone(cfg.DisabledProviders)
	if cfg.Keybindings != nil {
		kb := make(KeybindingOverrides, len(cfg.Keybindings))
		for k, chords := range cfg.Keybindings {
			cp := make([]KeyChord, len(chords))
			for i, c := range chords {
				c.Codes = slices.Clone(c.Codes)
				cp[i] = c
			}
			kb[k] = cp
		}
		cfg.Keybindings = kb
	}
	if cfg.Snippets != nil {
		snips := make([]Snippet, len(cfg.Snippets))
		for i, sn := range cfg.Snippets {
			sn.Chord = cloneKeyChordPtr(sn.Chord)
			snips[i] = sn
		}
		cfg.Snippets = snips
	}
	cfg.InstallUpdatesWhenIdle = cloneBoolPtr(cfg.InstallUpdatesWhenIdle)
	cfg.NotifyAgent = cloneBoolPtr(cfg.NotifyAgent)
	cfg.NotifyCommand = cloneBoolPtr(cfg.NotifyCommand)
	cfg.GlobalHotkey = cloneKeyChordPtr(cfg.GlobalHotkey)
	cfg.QuickEntryHotkey = cloneKeyChordPtr(cfg.QuickEntryHotkey)
	cfg.BotsHotkey = cloneKeyChordPtr(cfg.BotsHotkey)
	cfg.ChatDefaults = maps.Clone(cfg.ChatDefaults)
	cfg.AutoCompactWindows = maps.Clone(cfg.AutoCompactWindows)
	cfg.ComposerGlow = cloneBoolPtr(cfg.ComposerGlow)
	cfg.ShowLiveUsage = cloneBoolPtr(cfg.ShowLiveUsage)
	if cfg.Bots != nil {
		bots := make([]BotMeta, len(cfg.Bots))
		for i, b := range cfg.Bots {
			b.ShowBubble = cloneBoolPtr(b.ShowBubble)
			b.BubbleX = cloneIntPtr(b.BubbleX)
			b.BubbleY = cloneIntPtr(b.BubbleY)
			b.BubblePlaces = maps.Clone(b.BubblePlaces)
			b.WorktreeIDs = slices.Clone(b.WorktreeIDs)
			b.FollowedSessionIDs = slices.Clone(b.FollowedSessionIDs)
			if b.Expression != nil {
				e := *b.Expression
				b.Expression = &e
			}
			bots[i] = b
		}
		cfg.Bots = bots
	}
	cfg.BotJobs = slices.Clone(cfg.BotJobs)
	cfg.PutAwayBots = slices.Clone(cfg.PutAwayBots)
	if cfg.ArchivedBotJobs != nil {
		archived := make([]ArchivedBotJobMeta, len(cfg.ArchivedBotJobs))
		for i, j := range cfg.ArchivedBotJobs {
			if j.Session != nil {
				s := cloneSessionMeta(*j.Session)
				j.Session = &s
			}
			archived[i] = j
		}
		cfg.ArchivedBotJobs = archived
	}
	if cfg.Orchestrators != nil {
		orchs := make([]OrchestratorMeta, len(cfg.Orchestrators))
		for i, o := range cfg.Orchestrators {
			o.RoleIDs = slices.Clone(o.RoleIDs)
			orchs[i] = o
		}
		cfg.Orchestrators = orchs
	}
	if cfg.OrchestratorMembers != nil {
		members := make([]OrchestratorMemberMeta, len(cfg.OrchestratorMembers))
		for i, m := range cfg.OrchestratorMembers {
			m.SkillsRequired = slices.Clone(m.SkillsRequired)
			m.SkillsSeen = slices.Clone(m.SkillsSeen)
			members[i] = m
		}
		cfg.OrchestratorMembers = members
	}
	cfg.OrchestratorGates = slices.Clone(cfg.OrchestratorGates)
	cfg.OrchestratorRoles = slices.Clone(cfg.OrchestratorRoles)
	if cfg.OrchestratorRolesOff != nil {
		off := make(map[string][]string, len(cfg.OrchestratorRolesOff))
		for k, v := range cfg.OrchestratorRolesOff {
			off[k] = slices.Clone(v)
		}
		cfg.OrchestratorRolesOff = off
	}
	if cfg.AppExtensions != nil {
		exts := make([]AppExtensionRecord, len(cfg.AppExtensions))
		for i, e := range cfg.AppExtensions {
			e.Granted = slices.Clone(e.Granted)
			e.AutoUpdate = cloneBoolPtr(e.AutoUpdate)
			exts[i] = e
		}
		cfg.AppExtensions = exts
	}
	if cfg.Schedules != nil {
		scheds := make([]ScheduleMeta, len(cfg.Schedules))
		for i, a := range cfg.Schedules {
			a.ExpiresAt = cloneInt64Ptr(a.ExpiresAt)
			a.Runs = slices.Clone(a.Runs)
			if a.Chat != nil {
				c := *a.Chat
				a.Chat = &c
			}
			scheds[i] = a
		}
		cfg.Schedules = scheds
	}
	if cfg.AgentInstructions != nil {
		cfg.AgentInstructions = &AgentInstructions{
			Shared:  cfg.AgentInstructions.Shared,
			ByAgent: maps.Clone(cfg.AgentInstructions.ByAgent),
		}
	}
	cfg.ComputerUse = cloneBoolPtr(cfg.ComputerUse)
	cfg.OpenLinksInApp = cloneBoolPtr(cfg.OpenLinksInApp)
	cfg.ConfirmQuitWhileWorking = cloneBoolPtr(cfg.ConfirmQuitWhileWorking)
	cfg.MenuBarIcon = cloneBoolPtr(cfg.MenuBarIcon)
	cfg.BotBubbles = cloneBoolPtr(cfg.BotBubbles)
	if cfg.AgentUpdates != nil {
		au := *cfg.AgentUpdates
		au.CheckProviders = cloneBoolPtr(au.CheckProviders)
		cfg.AgentUpdates = &au
	}
	cfg.LegacyTasks = slices.Clone(cfg.LegacyTasks)
	cfg.LegacyTaskMembers = slices.Clone(cfg.LegacyTaskMembers)
	return cfg
}
