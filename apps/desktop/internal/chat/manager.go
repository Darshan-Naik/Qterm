package chat

import (
	"cmp"
	"slices"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
)

const flushInterval = 40 * time.Millisecond

// Emitter pushes chat events to the UI (typically Wails EventsEmit).
type Emitter func(Event)

// DeliverPrompt sends text (and any attachments) into a live agent session
// (PTY or headless).
type DeliverPrompt func(sessionID, prompt string, d Delivery) error

// Manager owns per-session chat timelines.
type Manager struct {
	mu        sync.Mutex
	chats     map[string]*chat
	emit      Emitter
	deliver   DeliverPrompt
	dirty     map[string]map[string]Item
	flushing  *time.Timer
	flushMu   sync.Mutex
	sideRoute map[string]bool // sessionID → route next agent turn onto side timeline
	// providerBacked reports sessions whose agent streams its own timeline
	// (thinking, tools), so the manager adds no synthetic cards for them.
	providerBacked func(sessionID string) bool
	onTurn         func(TurnEvent)
	initial        func(sessionID string) Choices
	loadNext       func(sessionID string) *NextAgent
	handOver       func(sessionID string, next NextAgent)
	// Told once about each tool server call that failed on a main timeline.
	onServerCallFailed func(sessionID string, item Item)
	// Numbers what is said about each chat's state, so the UI can tell a
	// snapshot that arrives late from a newer one. Guarded by mu.
	seq int64
	// Told as the agent begins each tool call on a main timeline.
	onStep func(sessionID, tool string)
	limits LimitKeeper
}

// TurnEvent is a main-timeline turn starting or ending.
type TurnEvent struct {
	SessionID string
	Working   bool
	// Reply is the agent's last message in the turn that just ended.
	Reply string
	// Interrupted: the turn was stopped rather than finished.
	Interrupted bool
	// Gone: the app ended the agent, and the turn went with it.
	Gone bool
	// Failed is why the message that started the turn never reached the agent.
	Failed string
	// Failure is why the turn didn't finish; nil when it did, or was stopped.
	Failure *Failure
	// Resumed: the turn carried on one a usage limit had stopped.
	Resumed bool
}

// DeliveryError is a send the timeline already shows as failed (a recovery
// card), so user-facing callers need not report it again.
type DeliveryError struct{ Err error }

func (e *DeliveryError) Error() string { return e.Err.Error() }
func (e *DeliveryError) Unwrap() error { return e.Err }

// SetProviderCheck marks which sessions stream their own thinking and tools.
func (m *Manager) SetProviderCheck(fn func(sessionID string) bool) {
	m.mu.Lock()
	m.providerBacked = fn
	m.mu.Unlock()
}

// SetTurnObserver is told when a main timeline starts or finishes a turn.
func (m *Manager) SetTurnObserver(fn func(TurnEvent)) {
	m.mu.Lock()
	m.onTurn = fn
	m.mu.Unlock()
}

// SetStepObserver is told as an agent begins each tool call of its turn.
func (m *Manager) SetStepObserver(fn func(sessionID, tool string)) {
	m.mu.Lock()
	m.onStep = fn
	m.mu.Unlock()
}

func (m *Manager) isProviderBackedLocked(sessionID string) bool {
	return m.providerBacked != nil && m.providerBacked(sessionID)
}

// turnChangeLocked returns the event to fire (outside the lock) when the
// main timeline's working flag flipped.
func (m *Manager) turnChangeLocked(c *chat, was bool) (TurnEvent, bool) {
	if c.working == was {
		return TurnEvent{}, false
	}
	c.workingSince = 0
	if c.working {
		c.workingSince = time.Now().UnixMilli()
	}
	if c.side {
		return TurnEvent{}, false
	}
	ev := TurnEvent{SessionID: c.sessionID, Working: c.working}
	if c.working {
		c.outOfPlan = false
	} else {
		ev.Reply = lastReplyLocked(c)
		ev.Interrupted = c.stopping
		ev.Resumed = c.resumed
		if !c.stopping {
			ev.Failure = c.failure
		}
		c.failedLast = ev.Failure != nil
		c.outOfPlan = c.failedLast && ev.Failure.Kind == FailureLimit
		if !c.failedLast && !c.stopping {
			c.resumed = false
		}
	}
	c.failure = nil
	c.stopping = false
	return ev, m.onTurn != nil
}

func (m *Manager) fireTurn(ev TurnEvent, ok bool) {
	if !ok {
		return
	}
	m.mu.Lock()
	fn := m.onTurn
	m.mu.Unlock()
	if fn != nil {
		fn(ev)
	}
}

// lastReplyLocked is the last assistant message after the last user message.
func lastReplyLocked(c *chat) string {
	for i := len(c.items) - 1; i >= 0; i-- {
		switch c.items[i].Kind {
		case "assistant":
			return strings.TrimSpace(c.items[i].Text)
		case "user":
			return ""
		}
	}
	return ""
}

type chat struct {
	sessionID  string
	items      []Item
	index      map[string]int
	working    bool
	mode       string
	model      string
	modelLabel string
	effort     string
	// The user (or the app for them) picked it: from then on the agent's own
	// report of what it runs doesn't replace it.
	modelChosen  bool
	effortChosen bool
	// What was chosen where the agent or model can't do it, gone back to once
	// there is one that can: the mode, and the level in force before a model
	// with none (or one whose levels aren't known yet).
	heldMode   string
	heldEffort string
	boosts     Boosts
	// next takes over with the next message; handingOver while it is doing so.
	next        *NextAgent
	handingOver bool
	suggestion  string
	err         string
	activity    string
	turnStart   time.Time
	// When it last went to work, epoch milliseconds, and the item that came last
	// with when: what the clocks beside the working line count from. Unlike
	// turnStart, also for a turn the agent began by itself.
	workingSince int64
	newest       *NewestItem
	lastPrompt   string
	canRetry     bool
	thinkID      string
	toolID       string
	permID       string
	planID       string
	contextUsed  int
	contextMax   int
	nextStep     string
	side         bool // true when this timeline is a side (lookup) chat
	bgTasks      []BackgroundTask
	approvals    []Approval
	// Calls the user said no to, by item id: their updates don't know it.
	declined   map[string]bool
	lastImages []Image
	// Sent while the agent was busy: these go, in order, as turns end.
	queue []queuedPrompt
	// Set when the user stops a turn: the queue waits until they send again.
	queueHeld bool
	// A queued prompt is on its way out; later sends wait behind it.
	draining      bool
	canUndoRewind bool
	// The running agent takes messages into the turn under way.
	steers bool
	// What of its settings it can change in that turn; nil until it runs.
	midTurn *MidTurnChanges
	// The user (or whoever steers it) asked for the turn to stop.
	stopping bool
	// Messages steered into the turn under way, oldest first, until it ends.
	steering []steeredPrompt
	// Set while it waits for a usage limit to reset.
	wait *LimitWait
	// Why the turn under way won't make it, as far as is known.
	failure *Failure
	// The last turn that ended was one that failed…
	failedLast bool
	// …on a usage limit: what is queued would only fail too.
	outOfPlan bool
	// Carried on after a limit, and not yet through a whole turn since: hitting
	// the next limit has it wait again.
	resumed bool
	// Fixes found for failed tool server calls, by item id. A nil entry is
	// a call already being looked at.
	toolFixes map[string][]Fix
}

// NewManager builds a chat manager.
func NewManager(emit Emitter, deliver DeliverPrompt) *Manager {
	return &Manager{
		chats:     make(map[string]*chat),
		emit:      emit,
		deliver:   deliver,
		dirty:     make(map[string]map[string]Item),
		sideRoute: make(map[string]bool),
	}
}

func (m *Manager) routeSession(sessionID string) string {
	if m.sideRoute[sessionID] {
		return sideKey(sessionID)
	}
	return sessionID
}

func (m *Manager) ensureSide(sessionID string) *chat {
	key := sideKey(sessionID)
	c, ok := m.chats[key]
	if !ok {
		c = &chat{
			sessionID: key,
			items:     nil,
			index:     make(map[string]int),
			mode:      ModeAsk,
			side:      true,
		}
		m.chats[key] = c
	}
	return c
}

func (m *Manager) get(sessionID string) *chat {
	c, ok := m.chats[sessionID]
	if !ok {
		c = &chat{
			sessionID: sessionID,
			items:     nil,
			index:     make(map[string]int),
			mode:      ModeAsk,
		}
		if m.initial != nil {
			start := m.initial(sessionID)
			c.mode = NormalizePermissionMode(start.Mode)
			c.model, c.modelChosen = start.Model, start.Model != ""
			c.effort, c.effortChosen = start.Effort, start.Effort != ""
			c.boosts = start.Boosts
		}
		if m.limits.Load != nil {
			c.wait = m.limits.Load(sessionID)
		}
		if m.loadNext != nil {
			c.next = m.loadNext(sessionID)
		}
		m.chats[sessionID] = c
	}
	return c
}

// snapshotLocked is the chat's whole state, its timeline included.
func (m *Manager) snapshotLocked(c *chat) State {
	st := m.metaLocked(c)
	st.Items = make([]Item, len(c.items))
	copy(st.Items, c.items)
	return st
}

// metaLocked is the chat's state without its timeline: what most changes
// touch, and cheap to send however long the conversation is.
func (m *Manager) metaLocked(c *chat) State {
	m.seq++
	st := State{
		SessionID:       c.sessionID,
		Seq:             m.seq,
		Working:         c.working,
		PermissionMode:  c.mode,
		Model:           c.model,
		Effort:          c.effort,
		Boosts:          c.boosts,
		Suggestion:      c.suggestion,
		Error:           c.err,
		CanRetry:        c.canRetry && c.lastPrompt != "",
		Activity:        c.activity,
		ContextUsed:     c.contextUsed,
		ContextMax:      c.contextMax,
		NextStep:        c.nextStep,
		BackgroundTasks: append([]BackgroundTask(nil), c.bgTasks...),
		Approvals:       append([]Approval(nil), c.approvals...),
		Queued:          c.queuedView(),
		TurnStartedAt:   c.workingSince,
		Newest:          c.newest,
		CanUndoRewind:   c.canUndoRewind,
		Steers:          c.steers,
		MidTurn:         c.midTurn,
	}
	if !c.working {
		st.TurnStartedAt = 0
	}
	// The choices shown are those of whoever answers the next message.
	if n := c.next; n != nil {
		st.NextAgent = n.AdapterID
		st.PermissionMode, st.Model, st.Effort, st.Boosts = n.Now.Mode, n.Now.Model, n.Now.Effort, n.Chosen.Boosts
		st.Steers, st.MidTurn = false, nil
	}
	return st
}

// push adds an item to the end of the timeline and returns it as kept: what is
// said there and then is from now, unless its record says when.
func (c *chat) push(it Item) Item {
	now := time.Now().UnixMilli()
	if it.At == 0 && (it.Kind == "user" || it.Kind == "assistant") {
		it.At = now
	}
	c.index[it.ID] = len(c.items)
	c.items = append(c.items, it)
	c.newest = &NewestItem{ID: it.ID, At: now}
	return it
}

func sideKey(sessionID string) string {
	return sessionID + "\x00side"
}

// Snapshot returns current state (empty items if never used).
func (m *Manager) Snapshot(sessionID string) State {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.snapshotLocked(m.get(sessionID))
}

// Send appends a user message and delivers the prompt to the agent.
func (m *Manager) Send(sessionID, prompt string) error {
	return m.SendWith(sessionID, prompt, Delivery{})
}

// SendWith is Send with attachments, or handed to the agent mid-turn.
func (m *Manager) SendWith(sessionID, prompt string, d Delivery) error {
	prompt = strings.TrimSpace(prompt)
	if sessionID == "" || prompt == "" {
		return errf("Need a session and a prompt.")
	}
	if d.UUID == "" {
		d.UUID = newUUID()
	}
	// Made before taking the lock: decoding an image takes a moment.
	item := withPreviews(Item{Kind: "user", Text: prompt, ImageCount: len(d.Images), UUID: d.UUID}, d.Images)
	m.mu.Lock()
	c := m.get(sessionID)
	if c.handingOver || (d.ifFree && (c.busyLocked() || c.wait != nil)) {
		m.mu.Unlock()
		return ErrBusy
	}
	if d.Now && c.canSteerLocked() {
		m.mu.Unlock()
		return m.steer(sessionID, item, d)
	}
	if c.next != nil {
		m.handOverLocked(c)
	}
	was := c.working
	id := shortID()
	item.ID = id
	item = c.push(item)
	c.working = true
	c.canRetry = false
	c.lastPrompt = prompt
	c.lastImages = d.Images
	c.turnStart = time.Now()
	c.err = ""
	c.activity = "thinking"
	c.thinkID = ""
	c.toolID = ""
	c.permID = ""
	c.planID = ""
	delete(m.sideRoute, sessionID) // main send owns the next agent turn
	m.markDirty(sessionID, item)
	if !m.isProviderBackedLocked(sessionID) {
		m.ensureThinkingLocked(c)
	}
	turn, fire := m.turnChangeLocked(c, was)
	working := true
	seq, since := m.nextSeqLocked(), c.workingSince
	m.mu.Unlock()
	m.emitEvent(Event{Type: "working", SessionID: sessionID, Seq: seq, Working: &working, TurnStartedAt: since})
	m.scheduleFlush()
	m.fireTurn(turn, fire)

	if m.deliver == nil {
		return errf("Chat delivery is not configured.")
	}
	if err := m.deliver(sessionID, prompt, d); err != nil {
		m.failTurn(sessionID, id, err.Error())
		return &DeliveryError{Err: err}
	}
	return nil
}

// steer puts a message into the turn under way: shown pending until the
// agent's next step takes it in.
func (m *Manager) steer(sessionID string, item Item, d Delivery) error {
	prompt := item.Text
	m.mu.Lock()
	c := m.get(sessionID)
	id := shortID()
	item.ID = id
	item.Steered = true
	item.Pending = true
	item = c.push(item)
	c.steering = append(c.steering, steeredPrompt{uuid: d.UUID, itemID: id, text: prompt, images: d.Images})
	c.lastPrompt = prompt
	c.lastImages = d.Images
	m.markDirty(sessionID, item)
	m.mu.Unlock()
	m.scheduleFlush()
	if m.deliver == nil {
		return errf("Chat delivery is not configured.")
	}
	if err := m.deliver(sessionID, prompt, d); err != nil {
		m.failTurn(sessionID, id, err.Error())
		return &DeliveryError{Err: err}
	}
	return nil
}

// Retry has the agent try again after a stop or error: the last message
// once more when nothing came of it, otherwise a nudge to carry on.
func (m *Manager) Retry(sessionID string) error {
	return m.tryAgain(sessionID, false)
}

const (
	modeNoticePrefix   = "mode-"
	modelNoticePrefix  = "model-"
	effortNoticePrefix = "effort-"
)

func isChoiceNotice(it Item) bool {
	return it.Kind == "notice" && (strings.HasPrefix(it.ID, modelNoticePrefix) ||
		strings.HasPrefix(it.ID, modeNoticePrefix) ||
		strings.HasPrefix(it.ID, effortNoticePrefix))
}

// trailingChoiceNoticeIndex returns the index of a trailing choice notice with
// prefix (ignoring other choice notices after it), or -1 when none is at the
// end of the timeline.
func trailingChoiceNoticeIndex(c *chat, prefix string) int {
	for i := len(c.items) - 1; i >= 0; i-- {
		it := c.items[i]
		if !isChoiceNotice(it) {
			break
		}
		if strings.HasPrefix(it.ID, prefix) {
			return i
		}
	}
	return -1
}

// putChoiceNoticeLocked records a mode, model or effort change on the timeline.
// Switching again before anything else lands on the timeline replaces the
// earlier notice of that kind instead of stacking another.
func (m *Manager) putChoiceNoticeLocked(c *chat, prefix, text string) {
	if i := trailingChoiceNoticeIndex(c, prefix); i >= 0 {
		it := c.items[i]
		it.Text = text
		c.items[i] = it
		m.markDirty(c.sessionID, it)
		return
	}
	notice := Item{
		Kind: "notice",
		ID:   prefix + shortID(),
		Text: text,
	}
	c.push(notice)
	m.markDirty(c.sessionID, notice)
}

// SetPermissionMode updates the session mode and notifies the UI.
func (m *Manager) SetPermissionMode(sessionID, mode string) State {
	mode = NormalizePermissionMode(mode)
	m.mu.Lock()
	c := m.get(sessionID)
	c.mode, c.heldMode = mode, ""
	m.putChoiceNoticeLocked(c, modeNoticePrefix, permissionNotice(mode))
	st := m.metaLocked(c)
	m.mu.Unlock()
	m.emitMeta(sessionID, st)
	m.scheduleFlush()
	return st
}

// SetModel updates the session model and notifies the UI. The effort in force
// carries over, as the nearest of the levels the new one has (nil when they
// aren't known).
func (m *Manager) SetModel(sessionID, model string, levels []string) State {
	return m.SetModelNamed(sessionID, model, "", levels)
}

// SetModelNamed is SetModel with the display label for the timeline notice.
func (m *Manager) SetModelNamed(sessionID, model, label string, levels []string) State {
	model = strings.TrimSpace(model)
	label = strings.TrimSpace(label)
	m.mu.Lock()
	c := m.get(sessionID)
	c.model = model
	c.modelLabel = cmp.Or(label, model)
	c.modelChosen = model != ""
	wanted := cmp.Or(c.effort, c.heldEffort)
	if levels == nil && !c.effortChosen {
		// Only what the last model ran at: no reason to ask it of one nothing is
		// known of.
		wanted = c.heldEffort
	}
	c.carryEffortLocked(wanted, levels)
	// A trailing effort notice is folded into the model notice (which names both).
	if i := trailingChoiceNoticeIndex(c, effortNoticePrefix); i >= 0 {
		it := c.items[i]
		delete(c.index, it.ID)
		c.items = slices.Delete(c.items, i, i+1)
		for j := i; j < len(c.items); j++ {
			c.index[c.items[j].ID] = j
		}
		m.putChoiceNoticeLocked(c, modelNoticePrefix, modelNotice(c.modelLabel, c.effort))
		st := m.snapshotLocked(c)
		m.mu.Unlock()
		m.emitState(sessionID, st)
		m.scheduleFlush()
		return st
	}
	m.putChoiceNoticeLocked(c, modelNoticePrefix, modelNotice(c.modelLabel, c.effort))
	st := m.metaLocked(c)
	m.mu.Unlock()
	m.emitMeta(sessionID, st)
	m.scheduleFlush()
	return st
}

// SetEffort updates the session reasoning effort and notifies the UI.
func (m *Manager) SetEffort(sessionID, effort string) State {
	effort = strings.TrimSpace(effort)
	m.mu.Lock()
	c := m.get(sessionID)
	c.effort, c.heldEffort = effort, ""
	c.effortChosen = effort != ""
	// If the model was just switched before any prompt, update that notice in
	// place so it shows "Model changed to <model> <effort>" as one line.
	if trailingChoiceNoticeIndex(c, modelNoticePrefix) >= 0 {
		m.putChoiceNoticeLocked(c, modelNoticePrefix, modelNotice(cmp.Or(c.modelLabel, c.model), c.effort))
	} else {
		m.putChoiceNoticeLocked(c, effortNoticePrefix, effortNotice(c.effort))
	}
	st := m.metaLocked(c)
	m.mu.Unlock()
	m.emitMeta(sessionID, st)
	m.scheduleFlush()
	return st
}

// carryEffortLocked keeps to the level wanted, as the nearest there is. Nil
// levels aren't known, so it is left to the agent to take it or not.
func (c *chat) carryEffortLocked(wanted string, levels []string) {
	c.effort, c.heldEffort = "", ""
	switch {
	case wanted == "" || levels == nil:
		c.effort = wanted
	default:
		c.effort = NearestEffort(wanted, levels)
	}
	if c.effortChosen = c.effort != ""; !c.effortChosen {
		c.heldEffort = wanted
	}
}

// CarryEffort holds the effort chosen for a chat to the levels its model has. It
// returns the one now in force, and whether that is another.
func (m *Manager) CarryEffort(sessionID string, levels []string) (effort string, changed bool) {
	m.mu.Lock()
	c := m.get(sessionID)
	wanted, was := c.heldEffort, ""
	if c.effortChosen {
		wanted, was = c.effort, c.effort
	}
	if wanted == "" || levels == nil || slices.Contains(levels, was) {
		m.mu.Unlock()
		return was, false
	}
	c.carryEffortLocked(wanted, levels)
	effort = c.effort
	st := m.metaLocked(c)
	m.mu.Unlock()
	if effort == was {
		return effort, false
	}
	m.emitMeta(sessionID, st)
	return effort, true
}

// FitMode holds a chat to a mode its agent and model have (see ModeInForce). It
// returns the one now in force, and whether that is another.
func (m *Manager) FitMode(sessionID string, own []string, model *ModelInfo) (mode string, changed bool) {
	m.mu.Lock()
	c := m.get(sessionID)
	wanted := cmp.Or(c.heldMode, c.mode)
	mode = ModeInForce(wanted, own, model)
	c.heldMode = ""
	if mode != wanted {
		c.heldMode = wanted
	}
	changed = mode != c.mode
	c.mode = mode
	st := m.metaLocked(c)
	m.mu.Unlock()
	if changed {
		m.emitMeta(sessionID, st)
	}
	return mode, changed
}

// Choices is the mode, model and effort a chat runs with, and what is turned on
// for it. Empty model and effort are the agent's own.
type Choices struct {
	Mode   string
	Model  string
	Effort string
	Boosts Boosts
}

// SetInitialChoices is asked what a chat starts out with when it is first
// opened: what was chosen for that session before.
func (m *Manager) SetInitialChoices(fn func(sessionID string) Choices) {
	m.mu.Lock()
	m.initial = fn
	m.mu.Unlock()
}

// Choices is what has been chosen for a session, leaving out what the agent
// only reported. What its agent or model can't do is in it all the same: InForce
// is what it runs with.
func (m *Manager) Choices(sessionID string) Choices {
	out := m.InForce(sessionID)
	m.mu.Lock()
	defer m.mu.Unlock()
	c := m.get(sessionID)
	out.Mode, out.Effort = cmp.Or(c.heldMode, out.Mode), cmp.Or(c.heldEffort, out.Effort)
	return out
}

// InForce is Choices, held to what the session's agent and model can do.
func (m *Manager) InForce(sessionID string) Choices {
	m.mu.Lock()
	defer m.mu.Unlock()
	c := m.get(sessionID)
	out := Choices{Mode: c.mode, Boosts: c.boosts}
	if c.modelChosen {
		out.Model = c.model
	}
	if c.effortChosen {
		out.Effort = c.effort
	}
	return out
}

// OwnEffort is the model a chat runs and the effort the agent runs it at by
// itself; effort is "" when the user chose one, or the agent hasn't said.
func (m *Manager) OwnEffort(sessionID string) (model, effort string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	c := m.get(sessionID)
	if c.effortChosen {
		return c.model, ""
	}
	return c.model, c.effort
}

// ReportMeta takes in what the agent says it is running with. Its mode is
// always the one in force; its model and effort only fill in what nobody
// chose.
func (m *Manager) ReportMeta(sessionID, mode, model, effort string) {
	m.mu.Lock()
	c := m.get(sessionID)
	if strings.TrimSpace(mode) != "" {
		// A mode of its own choosing (out of a plan, say) is what holds now.
		if mode = NormalizePermissionMode(mode); mode != c.mode {
			c.mode, c.heldMode = mode, ""
		}
	}
	if model = strings.TrimSpace(model); model != "" && !c.modelChosen {
		c.model = model
	}
	if effort = strings.TrimSpace(effort); effort != "" && !c.effortChosen {
		c.effort = effort
	}
	st := m.metaLocked(c)
	m.mu.Unlock()
	m.emitMeta(sessionID, st)
}

// SyncMeta puts choices made for a session on it without a timeline notice.
// Empty ones leave what it has.
func (m *Manager) SyncMeta(sessionID, mode, model, effort string) State {
	m.mu.Lock()
	c := m.get(sessionID)
	if strings.TrimSpace(mode) != "" {
		c.mode, c.heldMode = NormalizePermissionMode(mode), ""
		if trailingChoiceNoticeIndex(c, modeNoticePrefix) >= 0 {
			m.putChoiceNoticeLocked(c, modeNoticePrefix, permissionNotice(c.mode))
			m.scheduleFlush()
		}
	}
	if strings.TrimSpace(model) != "" {
		c.model = strings.TrimSpace(model)
		c.modelChosen = true
	}
	if strings.TrimSpace(effort) != "" {
		c.effort, c.heldEffort = strings.TrimSpace(effort), ""
		c.effortChosen = true
	}
	st := m.metaLocked(c)
	m.mu.Unlock()
	m.emitMeta(sessionID, st)
	return st
}

// RespondPermission resolves a pending permission card.
func (m *Manager) RespondPermission(sessionID, itemID string, approved bool) error {
	m.mu.Lock()
	c := m.get(sessionID)
	it, ok := m.itemByID(c, itemID)
	if !ok || it.Kind != "permission" {
		m.mu.Unlock()
		return errf("No permission prompt to answer.")
	}
	if approved {
		it.Status = "approved"
	} else {
		it.Status = "denied"
	}
	it.Streaming = false
	c.items[c.index[itemID]] = it
	if c.permID == itemID {
		c.permID = ""
	}
	m.markDirty(sessionID, it)
	m.mu.Unlock()
	m.scheduleFlush()
	return nil
}

// ObserveAgent turns hook animate payloads into streaming cards.
func (m *Manager) ObserveAgent(sessionID, intentType string, payload map[string]any) {
	if sessionID == "" || intentType != "animate" {
		return
	}
	state, _ := payload["state"].(string)
	tool, _ := payload["tool"].(string)
	summary, _ := payload["summary"].(string)
	phase, _ := payload["phase"].(string)
	steps := planStepsFromPayload(payload["planSteps"])

	var turn TurnEvent
	fire := false
	defer func() { m.fireTurn(turn, fire) }()
	m.mu.Lock()
	defer m.mu.Unlock()
	target := m.routeSession(sessionID)
	var c *chat
	if target != sessionID {
		c = m.ensureSide(sessionID)
	} else {
		c = m.get(sessionID)
	}
	was := c.working
	defer func() {
		c.stopping = c.stopping || state == "idle" || state == "none"
		turn, fire = m.turnChangeLocked(c, was)
	}()
	c.activity = state

	switch state {
	case "thinking", "tool_use", "editing", "running", "searching", "connecting", "background":
		c.working = true
		c.canRetry = false
		c.err = ""
		planOnly := len(steps) > 0 && isPlanTool(tool)
		if !planOnly && tool != "" && (phase == "pre" || phase == "") {
			m.upsertToolLocked(c, tool, summary, "running")
			m.finishThinkingLocked(c)
		} else if !planOnly && tool != "" && phase == "error" {
			m.upsertToolLocked(c, tool, summary, "error")
		} else if !planOnly && tool != "" && phase == "post" {
			m.upsertToolLocked(c, tool, summary, "done")
		} else if state == "thinking" {
			m.ensureThinkingLocked(c)
		}
		if len(steps) > 0 {
			m.finishThinkingLocked(c)
			m.upsertPlanLocked(c, steps)
		}
		m.scheduleFlush()
	case "action_required":
		// Stopped on the user, the turn is still under way: whoever waits for its
		// end goes on waiting.
		m.finishThinkingLocked(c)
		if tool != "" {
			m.upsertToolLocked(c, tool, summary, "pending")
		}
		m.upsertPermissionLocked(c, tool, summary)
		if len(steps) > 0 {
			m.upsertPlanLocked(c, steps)
		}
		m.scheduleFlush()
	case "none", "task_complete", "idle":
		c.working = false
		c.canRetry = c.lastPrompt != ""
		c.activity = ""
		m.endTurnLocked(c)
		m.finishThinkingLocked(c)
		c.thinkID = "" // end of turn: next prompt gets a fresh thinking card
		m.finishRunningToolsLocked(c)
		if tool != "" && phase == "post" {
			m.upsertToolLocked(c, tool, summary, "done")
		}
		if len(steps) > 0 {
			m.upsertPlanLocked(c, steps)
		}
		if state == "task_complete" {
			m.upsertNextStepLocked(c, summary)
		}
		if m.sideRoute[sessionID] && (state == "none" || state == "task_complete" || state == "idle") {
			delete(m.sideRoute, sessionID)
		}
		m.scheduleFlush()
	}
}

// UpsertItem adds or replaces a timeline item (from hooks / adapters).
func (m *Manager) UpsertItem(sessionID string, item Item) {
	if sessionID == "" || item.ID == "" {
		return
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	target := m.routeSession(sessionID)
	var c *chat
	if target != sessionID {
		c = m.ensureSide(sessionID)
	} else {
		c = m.get(sessionID)
	}
	item.Declined = item.Declined || c.declined[item.ID]
	item, look := m.serverCallFixesLocked(c, item)
	_, shown := c.index[item.ID]
	m.noteFailureLocked(c, item, !shown)
	if i, ok := c.index[item.ID]; ok {
		if item.At == 0 {
			item.At = c.items[i].At
		}
		c.items[i] = item
	} else {
		item = c.push(item)
		if item.Kind == "tool" && item.AgentID == "" && !c.side && c.working && m.onStep != nil {
			// Not inline: the observer may talk back to this agent.
			go m.onStep(sessionID, item.Name)
		}
	}
	m.markDirty(c.sessionID, item)
	m.showOwnPlanLocked(c, item)
	m.stepEndedLocked(c, item)
	m.scheduleFlush()
	if look && m.onServerCallFailed != nil {
		go m.onServerCallFailed(sessionID, item)
	}
}

// SetWorking updates the turn flag.
func (m *Manager) SetWorking(sessionID string, working bool) {
	m.mu.Lock()
	target := m.routeSession(sessionID)
	var c *chat
	if target != sessionID {
		c = m.ensureSide(sessionID)
	} else {
		c = m.get(sessionID)
	}
	was := c.working
	c.working = working
	emitType := "working"
	emitSID := sessionID
	if c.side {
		emitType = "side-working"
	}
	if !working {
		c.canRetry = c.lastPrompt != ""
		c.activity = ""
		m.endTurnLocked(c)
		m.finishThinkingLocked(c)
		c.thinkID = ""
		m.finishRunningToolsLocked(c)
		if m.sideRoute[sessionID] {
			delete(m.sideRoute, sessionID)
		}
	} else {
		c.canRetry = false
	}
	turn, fire := m.turnChangeLocked(c, was)
	side, since := c.side, c.workingSince
	seq := m.nextSeqLocked()
	st := m.metaLocked(c)
	m.mu.Unlock()
	m.emitEvent(Event{Type: emitType, SessionID: emitSID, Seq: seq, Working: &working, TurnStartedAt: since})
	if !side {
		m.emitMeta(sessionID, st)
	}
	m.scheduleFlush()
	m.fireTurn(turn, fire)
	// The turn ended: the next queued message can go.
	if !working && !side {
		m.drainQueue(sessionID)
	}
}

// endTurnLocked settles what the turn that just ended leaves behind: its
// steered messages, and how long it took on the message that started it
// (steered ones joined the turn; they didn't start it).
func (m *Manager) endTurnLocked(c *chat) {
	m.settleSteeredLocked(c, true)
	if c.turnStart.IsZero() {
		return
	}
	if i := lastStarterLocked(c); i >= 0 {
		c.items[i].DurationMs = time.Since(c.turnStart).Milliseconds()
		m.markDirty(c.sessionID, c.items[i])
	}
	c.turnStart = time.Time{}
}

// AppendAssistant grows or starts an assistant message (streamed text).
func (m *Manager) AppendAssistant(sessionID, itemID, text string) {
	if sessionID == "" || itemID == "" {
		return
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	target := m.routeSession(sessionID)
	var c *chat
	if target != sessionID {
		c = m.ensureSide(sessionID)
	} else {
		c = m.get(sessionID)
	}
	if i, ok := c.index[itemID]; ok {
		it := c.items[i]
		it.Text = text
		it.Streaming = true
		c.items[i] = it
		m.markDirty(c.sessionID, it)
	} else {
		it := Item{Kind: "assistant", ID: itemID, Text: text, Streaming: true}
		it = c.push(it)
		m.markDirty(c.sessionID, it)
	}
	m.finishThinkingLocked(c)
	m.scheduleFlush()
}

// MarkInterrupted records that the user stopped the turn.
func (m *Manager) MarkInterrupted(sessionID string) {
	m.mu.Lock()
	c := m.get(sessionID)
	was := c.working
	c.working, c.stopping = false, true
	c.canRetry = c.lastPrompt != ""
	c.activity = ""
	c.err = ""
	m.finishThinkingLocked(c)
	c.thinkID = ""
	m.finishRunningToolsLocked(c)
	m.upsertRecoveryLocked(c, "Stopped", "Pick up from here, retry, or rewind the last turn.")
	turn, fire := m.turnChangeLocked(c, was)
	st := m.metaLocked(c)
	working := false
	m.mu.Unlock()
	m.emitEvent(Event{Type: "working", SessionID: sessionID, Seq: st.Seq, Working: &working})
	m.emitMeta(sessionID, st)
	m.scheduleFlush()
	m.fireTurn(turn, fire)
}

// Clear removes a session's chat state (including any side-chat state).
func (m *Manager) Clear(sessionID string) {
	sk := sideKey(sessionID)
	m.mu.Lock()
	delete(m.chats, sessionID)
	delete(m.dirty, sessionID)
	delete(m.chats, sk)
	delete(m.dirty, sk)
	delete(m.sideRoute, sessionID)
	m.mu.Unlock()
	m.emitEvent(Event{Type: "cleared", SessionID: sessionID})
}

// IsActive reports whether the session has chat state.
func (m *Manager) IsActive(sessionID string) bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	_, ok := m.chats[sessionID]
	return ok
}

// PermissionMode returns the current mode for a session.
func (m *Manager) PermissionMode(sessionID string) string {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.get(sessionID).mode
}

// Model returns the current model for a session.
func (m *Manager) Model(sessionID string) string {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.get(sessionID).model
}

func (m *Manager) itemByID(c *chat, id string) (Item, bool) {
	i, ok := c.index[id]
	if !ok || i < 0 || i >= len(c.items) {
		return Item{}, false
	}
	return c.items[i], true
}

func firstLine(s string) string {
	s = strings.TrimSpace(s)
	if i := strings.IndexByte(s, '\n'); i >= 0 {
		s = strings.TrimSpace(s[:i])
	}
	if len(s) > 120 {
		return s[:117] + "…"
	}
	return s
}

func (m *Manager) markDirty(sessionID string, item Item) {
	bag, ok := m.dirty[sessionID]
	if !ok {
		bag = make(map[string]Item)
		m.dirty[sessionID] = bag
	}
	bag[item.ID] = item
}

func (m *Manager) scheduleFlush() {
	// Called with and without m.mu held, so the timer has its own lock.
	m.flushMu.Lock()
	defer m.flushMu.Unlock()
	if m.flushing != nil {
		return
	}
	m.flushing = time.AfterFunc(flushInterval, m.flush)
}

func (m *Manager) flush() {
	m.flushMu.Lock()
	m.flushing = nil
	m.flushMu.Unlock()
	m.mu.Lock()
	batch := make(map[string][]Item, len(m.dirty))
	for sid, bag := range m.dirty {
		batch[sid] = m.inOrderLocked(sid, bag)
	}
	m.dirty = make(map[string]map[string]Item)
	m.mu.Unlock()
	for sid, bag := range batch {
		emitType := "item"
		emitSID := sid
		if strings.Contains(sid, "\x00side") {
			emitType = "side-item"
			emitSID = strings.SplitN(sid, "\x00", 2)[0]
		}
		for _, item := range bag {
			it := item
			m.emitEvent(Event{Type: emitType, SessionID: emitSID, Item: &it})
		}
	}
}

// inOrderLocked lists changed items by their place on the timeline: the UI
// appends the ones it hasn't seen, so two that are new go out in order.
func (m *Manager) inOrderLocked(sessionID string, bag map[string]Item) []Item {
	items := make([]Item, 0, len(bag))
	for _, it := range bag {
		items = append(items, it)
	}
	if c, ok := m.chats[sessionID]; ok && len(items) > 1 {
		sort.Slice(items, func(i, j int) bool { return c.index[items[i].ID] < c.index[items[j].ID] })
	}
	return items
}

func (m *Manager) nextSeqLocked() int64 {
	m.seq++
	return m.seq
}

func (m *Manager) emitEvent(ev Event) {
	if m.emit != nil {
		m.emit(ev)
	}
}

func (m *Manager) emitState(sessionID string, st State) {
	cp := st
	m.emitEvent(Event{Type: "state", SessionID: sessionID, Seq: st.Seq, State: &cp})
}

// emitMeta pushes everything but the timeline.
func (m *Manager) emitMeta(sessionID string, st State) {
	cp := st
	cp.Items = nil
	m.emitEvent(Event{Type: "meta", SessionID: sessionID, Seq: st.Seq, State: &cp})
}

func newUUID() string { return uuid.NewString() }

func shortID() string {
	id := uuid.NewString()
	if len(id) > 12 {
		id = id[:12]
	}
	return id
}

type chatError string

func (e chatError) Error() string { return string(e) }

func errf(msg string) error { return chatError(msg) }
