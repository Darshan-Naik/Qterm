package main

import (
	"context"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"qterm/internal/agentcli"
	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/sessionhandoff"
)

// A session's whole conversation, read from the agents' own records: each
// earlier agent's part, then the current one's.

func (a *App) handoffsWaiting() *sessionhandoff.PendingStore {
	a.pendingOnce.Do(func() {
		dir := ""
		if a.store != nil {
			dir = a.store.DataDir()
		}
		a.pendingHandoffs = sessionhandoff.NewPendingStore(dir)
	})
	return a.pendingHandoffs
}

// conversationParts lists the records a session's conversation is in,
// oldest first. The last is its current agent's, with no ResumeID until that
// agent has one.
func (a *App) conversationParts(meta config.SessionMeta) []config.EarlierConversation {
	return append(slices.Clone(meta.EarlierConversations), config.EarlierConversation{
		AdapterID: sessionAdapterID(meta.AdapterID, meta.AgentCLI),
		ResumeID:  meta.AgentSessionID,
		Cwd:       a.chatCwd(meta),
	})
}

// readRecord is one agent's part. An unreadable record doesn't hide the
// others', so it is just empty.
func (a *App) readRecord(rec config.EarlierConversation) []chat.Item {
	if rec.ResumeID == "" {
		return nil
	}
	provider, ok := a.chatProvider(rec.AdapterID)
	if !ok {
		return nil
	}
	items, err := provider.LoadChatHistory(rec.Cwd, rec.ResumeID)
	if err != nil {
		return nil
	}
	return items
}

// readConversation reads all of a session's conversation. A part that was
// itself handed over, without the session knowing where from, has the record
// it came from looked for; once found it is kept.
func (a *App) readConversation(meta config.SessionMeta) []chat.Item {
	recs := a.conversationParts(meta)
	parts := make([][]chat.Item, len(recs))
	var wg sync.WaitGroup
	for i, rec := range recs {
		wg.Add(1)
		go func() {
			defer wg.Done()
			parts[i] = a.readRecord(rec)
		}()
	}
	wg.Wait()

	known := map[string]bool{}
	for _, rec := range recs {
		known[rec.ResumeID] = true
	}
	found := false
	for {
		first := chat.Part{Items: parts[0]}.FirstMessage()
		rec, ok := a.findHandedConversation(recs[len(recs)-1].Cwd, first, known)
		if !ok {
			break
		}
		items := a.readRecord(rec)
		if len(items) == 0 {
			break
		}
		known[rec.ResumeID] = true
		recs = slices.Insert(recs, 0, rec)
		parts = slices.Insert(parts, 0, items)
		found = true
	}
	if found {
		a.keepEarlierConversations(meta, recs[:len(recs)-1])
	}

	return joinRecords(recs, parts)
}

// joinRecords is one conversation out of what each agent has of it.
func joinRecords(recs []config.EarlierConversation, parts [][]chat.Item) []chat.Item {
	joined := make([]chat.Part, len(recs))
	for i, rec := range recs {
		key := rec.ResumeID
		if key == "" {
			key = "new"
		}
		to := chat.Handoff{AgentID: rec.AdapterID, AgentName: agentName(rec.AdapterID)}
		if i > 0 {
			to = handedBy(to, recs[i-1])
		}
		joined[i] = chat.Part{Key: key, Agent: to, Items: parts[i]}
	}
	return chat.JoinParts(joined)
}

// handedBy is a hand-over with who it came from.
func handedBy(to chat.Handoff, from config.EarlierConversation) chat.Handoff {
	to.Model = from.ToModel
	to.FromID, to.FromName, to.FromModel = from.AdapterID, agentName(from.AdapterID), from.FromModel
	return to
}

// keepEarlierConversations records what came before a session's conversation,
// worked out after the fact, unless the session has moved on meanwhile.
func (a *App) keepEarlierConversations(was config.SessionMeta, earlier []config.EarlierConversation) {
	if a.store == nil {
		return
	}
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Sessions {
			s := &cfg.Sessions[i]
			if s.ID == was.ID && s.AgentSessionID == was.AgentSessionID {
				s.EarlierConversations = slices.Clone(earlier)
				return
			}
		}
	})
}

// ── Finding the conversation a hand-off was copied from ─────────────────────

const (
	handedProbes     = 3
	handedProbeChars = 120
	handedSearchTime = 10 * time.Second
)

var (
	// Tool calls listed after what was said are the brief's own wording.
	handedToolsRE = regexp.MustCompile(`(?:^|\n\n)- \S+: `)
	// Text a transcript holds exactly as it was said: nothing JSON escapes.
	plainRunRE = regexp.MustCompile("[A-Za-z0-9 .,:;()_`*#/-]{24,}")
)

// handedProbe is a run of an item's text to find its transcript by.
func handedProbe(it sessionhandoff.Item) string {
	said := it.Text
	if at := handedToolsRE.FindStringIndex(said); at != nil {
		said = said[:at[0]]
	}
	longest := ""
	for _, run := range plainRunRE.FindAllString(said, -1) {
		if len(run) > len(longest) {
			longest = run
		}
	}
	if len(longest) > handedProbeChars {
		longest = longest[:handedProbeChars]
	}
	return strings.TrimSpace(longest)
}

// findHandedConversation finds the record a hand-off was copied from, by
// what was said in it. known are records already part of the conversation.
func (a *App) findHandedConversation(cwd, message string, known map[string]bool) (config.EarlierConversation, bool) {
	from := sessionhandoff.InlineFrom(message)
	if from == "" {
		return config.EarlierConversation{}, false
	}
	adapterID := ""
	for _, ad := range agentcli.All() {
		if ad.Name() == from {
			adapterID = ad.ID()
			break
		}
	}
	if adapterID == "" {
		return config.EarlierConversation{}, false
	}
	var probes []string
	for _, it := range sessionhandoff.ItemsFromInline(message) {
		if p := handedProbe(it); p != "" {
			probes = append(probes, p)
		}
	}
	// The end of the copy is the part that is never cut.
	if len(probes) > handedProbes {
		probes = probes[len(probes)-handedProbes:]
	}
	if len(probes) == 0 {
		return config.EarlierConversation{}, false
	}
	ctx, cancel := context.WithTimeout(context.Background(), handedSearchTime)
	defer cancel()
	hits := agentcli.ConversationsWithAll(ctx, adapterID, cwd, probes)
	// Whatever else quotes the conversation came after it.
	for _, hit := range hits {
		if !known[hit.ID] {
			return config.EarlierConversation{AdapterID: adapterID, ResumeID: hit.ID, Cwd: hit.Cwd}, true
		}
	}
	return config.EarlierConversation{}, false
}

// ── Loading it into the chat ────────────────────────────────────────────────

// loadChatHistory puts the session's earlier conversation ahead of its
// timeline, once. Concurrent callers wait on the same load. A conversation
// that starts here has no record yet: what is sent and streamed from now on
// is all of it.
func (a *App) loadChatHistory(sessionID string) {
	if a.chat == nil || sessionID == "" {
		return
	}
	a.historyMu.Lock()
	a.ensureHistoryMapsLocked()
	if a.historyDone[sessionID] {
		a.historyMu.Unlock()
		return
	}
	if wait := a.historyLoads[sessionID]; wait != nil {
		a.historyMu.Unlock()
		<-wait
		return
	}
	meta, ok := a.sessionMeta(sessionID)
	if !ok || (meta.AgentSessionID == "" && len(meta.EarlierConversations) == 0) {
		a.historyDone[sessionID] = true
		a.historyMu.Unlock()
		return
	}
	done := make(chan struct{})
	a.historyLoads[sessionID] = done
	a.historyMu.Unlock()

	if items := a.readConversation(meta); len(items) > 0 {
		a.chat.MergeHistory(sessionID, items)
	}

	a.historyMu.Lock()
	delete(a.historyLoads, sessionID)
	a.historyDone[sessionID] = true
	a.historyMu.Unlock()
	close(done)
}

func (a *App) ensureHistoryMapsLocked() {
	if a.historyDone == nil {
		a.historyDone = map[string]bool{}
		a.historyLoads = map[string]chan struct{}{}
	}
}

func (a *App) markHistoryLoaded(sessionID string) {
	a.historyMu.Lock()
	a.ensureHistoryMapsLocked()
	a.historyDone[sessionID] = true
	a.historyMu.Unlock()
}

// reloadChatHistory replaces the timeline with the agents' own records of
// the conversation (it may have gone on in the terminal).
func (a *App) reloadChatHistory(sessionID string) {
	if a.chat == nil {
		return
	}
	meta, ok := a.sessionMeta(sessionID)
	if !ok {
		return
	}
	if items := a.readConversation(meta); len(items) > 0 {
		a.chat.ReplaceItems(sessionID, items)
	}
	a.markHistoryLoaded(sessionID)
}

// ── Which session holds a conversation ──────────────────────────────────────

// sessionsByConversation finds the session that holds each conversation, by
// the agent's id for it. A chat that switched agents holds the earlier parts
// too, so opening one from history shows that chat, not a second session on
// half of it. A session whose current conversation it is comes first.
func sessionsByConversation(sessions []config.SessionMeta, archived bool) map[string]config.SessionMeta {
	byID := map[string]config.SessionMeta{}
	for _, s := range sessions {
		if s.Archived != archived {
			continue
		}
		for _, part := range s.EarlierConversations {
			byID[part.ResumeID] = s
		}
	}
	for _, s := range sessions {
		if s.Archived == archived && s.AgentSessionID != "" {
			byID[s.AgentSessionID] = s
		}
	}
	return byID
}

// sessionHolding is the session a past conversation is part of: an open one
// before an archived one.
func (a *App) sessionHolding(conversationID string) (config.SessionMeta, bool) {
	if a.store == nil || conversationID == "" {
		return config.SessionMeta{}, false
	}
	sessions := a.store.Get().Sessions
	for _, archived := range []bool{false, true} {
		if s, ok := sessionsByConversation(sessions, archived)[conversationID]; ok {
			return s, true
		}
	}
	return config.SessionMeta{}, false
}

// ── The conversation as text ────────────────────────────────────────────────

// conversationItems is a session's conversation as things stand. One that
// hasn't been opened since the app started, or is held in a terminal, is
// read from its record, which says the same.
func (a *App) conversationItems(meta config.SessionMeta) []chat.Item {
	timeline := func() []chat.Item {
		if a.chat == nil || !a.chat.IsActive(meta.ID) {
			return nil
		}
		return a.chat.Snapshot(meta.ID).Items
	}
	if a.isChatView(meta.ID) && a.chat != nil && a.chat.IsActive(meta.ID) {
		a.loadChatHistory(meta.ID)
		if items := timeline(); len(items) > 0 {
			return items
		}
	}
	if items := a.readConversation(meta); len(items) > 0 {
		return items
	}
	return timeline()
}

// chatTranscript is the end of a chat as plain text, at most maxChars of it.
// before is where to stop, as a position in the whole text: the start of one
// answer reads the part that comes ahead of it. Negative means the end.
func (a *App) chatTranscript(meta config.SessionMeta, maxChars, before int) (text string, start int) {
	whole := chat.Transcript(a.conversationItems(meta))
	end := len(whole)
	if before >= 0 && before < end {
		end = before
	}
	start = max(0, end-maxChars)
	for start < end && !utf8.RuneStart(whole[start]) {
		start++
	}
	for end > start && end < len(whole) && !utf8.RuneStart(whole[end]) {
		end--
	}
	return whole[start:end], start
}
