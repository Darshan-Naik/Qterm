package main

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"time"

	"qterm/internal/activity"
	"qterm/internal/agentcli"
	"qterm/internal/bots"
	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/delegation"
	"qterm/internal/managed"
	"qterm/internal/orchestrators"
	"qterm/internal/prompttext"
	"qterm/internal/schedules"
	"qterm/internal/sessionsearch"
)

// Keeping the index of what was said (internal/sessionsearch) in step with the
// sessions: as each turn ends, whenever the search is opened, and on a timer
// for what goes on unseen. All of it runs behind the app, one session at a
// time, and most of it is a look at when a file last changed.

const (
	talkFirstPass   = 8 * time.Second
	talkPassEvery   = 5 * time.Minute
	talkSettle      = 1500 * time.Millisecond
	talkNewsDelay   = 400 * time.Millisecond
	eventTalkNews   = "sessions:indexed"
	talkFolder      = "session-search"
	agentStartsPass = 20 // agents started per pass, for those that must be to be read
)

var errTalkUnread = errors.New("the conversation could not be read")

type talkIndex struct {
	once  sync.Once
	index *sessionsearch.Index

	mu       sync.Mutex
	settling map[string]*time.Timer
	news     *time.Timer
	stop     context.CancelFunc
	unfollow func()
}

func (a *App) sessionIndex() *sessionsearch.Index {
	a.talk.once.Do(func() {
		dir := filepath.Join(os.TempDir(), talkFolder)
		if a.store != nil {
			dir = filepath.Join(a.store.DataDir(), talkFolder)
		}
		a.talk.index = sessionsearch.New(dir)
	})
	return a.talk.index
}

func (a *App) startTalkIndex() {
	ctx, cancel := context.WithCancel(context.Background())
	t := &a.talk
	t.mu.Lock()
	t.stop = cancel
	t.settling = map[string]*time.Timer{}
	t.unfollow = a.activity.Subscribe(func(c activity.Change) {
		if c.Before.Busy() && !c.After.Busy() {
			a.indexTalkSoon(ctx, c.After.SessionID)
		}
	})
	t.mu.Unlock()
	go func() {
		wait := time.NewTimer(talkFirstPass)
		defer wait.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-wait.C:
			}
			a.indexTalk(ctx)
			wait.Reset(talkPassEvery)
		}
	}()
}

func (a *App) stopTalkIndex() {
	t := &a.talk
	t.mu.Lock()
	defer t.mu.Unlock()
	if t.stop == nil {
		return
	}
	t.stop()
	t.unfollow()
	for _, timer := range t.settling {
		timer.Stop()
	}
	if t.news != nil {
		t.news.Stop()
	}
}

// RefreshSessionSearch brings the index up to date, and returns once it is.
// What it finds on the way is announced as it goes.
func (a *App) RefreshSessionSearch() {
	a.indexTalk(context.Background())
}

// indexTalkSoon indexes a session whose turn just ended, once its agent has
// written the turn down. Asked for outright: an agent that keeps no file of
// its own leaves nothing to tell that it moved.
func (a *App) indexTalkSoon(ctx context.Context, sessionID string) {
	t := &a.talk
	t.mu.Lock()
	defer t.mu.Unlock()
	if timer := t.settling[sessionID]; timer != nil {
		timer.Stop()
	}
	t.settling[sessionID] = time.AfterFunc(talkSettle, func() {
		t.mu.Lock()
		delete(t.settling, sessionID)
		t.mu.Unlock()
		meta, ok := a.sessionMeta(sessionID)
		if ctx.Err() != nil || !ok || !inTalkIndex(meta, a.harnessState()) {
			return
		}
		starts := 1
		a.indexSession(meta, true, &starts)
	})
}

// indexTalk is one pass over every session, latest first, so when there is
// more than the index holds it is the oldest that go without.
func (a *App) indexTalk(ctx context.Context) {
	if a.store == nil {
		return
	}
	index := a.sessionIndex()
	sessions := a.talkSessions()
	slices.SortStableFunc(sessions, func(x, y config.SessionMeta) int {
		return int(lastWorkedIn(y)/1000 - lastWorkedIn(x)/1000)
	})
	over := map[string]bool{}
	starts, total := agentStartsPass, 0
	for _, meta := range sessions {
		if ctx.Err() != nil || a.shuttingDown {
			return
		}
		if total >= sessionsearch.MaxTotal {
			over[meta.ID] = true
			continue
		}
		a.indexSession(meta, false, &starts)
		total += index.Size(meta.ID)
	}
	// Asked again: sessions came and went meanwhile.
	keep := make(map[string]bool, len(sessions))
	for _, meta := range a.talkSessions() {
		keep[meta.ID] = !over[meta.ID]
	}
	index.Keep(keep)
}

func (a *App) indexSession(meta config.SessionMeta, force bool, starts *int) {
	index := a.sessionIndex()
	doc := talkDoc(meta)
	if doc.Conversation == "" {
		index.Forget(meta.ID)
		return
	}
	changed := index.Update(doc, force, func() (sessionsearch.Talk, error) {
		items, err := a.readTalk(meta, starts)
		return talkOf(items), err
	})
	if !changed {
		return
	}
	if _, ok := a.sessionMeta(meta.ID); !ok {
		// Deleted while it was being read.
		index.Forget(meta.ID)
		return
	}
	a.announceTalk()
}

// announceTalk tells an open search there is more to find.
func (a *App) announceTalk() {
	t := &a.talk
	t.mu.Lock()
	defer t.mu.Unlock()
	if t.news == nil {
		t.news = time.AfterFunc(talkNewsDelay, func() {
			t.mu.Lock()
			t.news = nil
			t.mu.Unlock()
			a.emit(eventTalkNews)
		})
	}
}

// inTalkIndex: a session of the user's with an agent. An orchestrator member's
// or a bot worker's is found through the one that runs it.
func inTalkIndex(meta config.SessionMeta, st managed.State) bool {
	return (isAgentSessionMeta(meta) || meta.AgentCLI != "") && !meta.Background && !managed.IsManaged(st, meta.ID)
}

func (a *App) talkSessions() []config.SessionMeta {
	if a.store == nil {
		return nil
	}
	st := a.harnessState()
	return slices.DeleteFunc(a.store.Get().Sessions, func(meta config.SessionMeta) bool {
		return !inTalkIndex(meta, st)
	})
}

func lastWorkedIn(meta config.SessionMeta) int64 {
	if meta.LastActiveAt > 0 {
		return meta.LastActiveAt
	}
	return meta.CreatedAt.UnixMilli()
}

// talkRecords is every record a session's conversation is in, oldest first,
// without the ones it moved off on a rewind.
func talkRecords(meta config.SessionMeta) []config.EarlierConversation {
	return slices.DeleteFunc(append(slices.Clone(meta.EarlierConversations), config.EarlierConversation{
		AdapterID: sessionAdapterID(meta.AdapterID, meta.AgentCLI),
		ResumeID:  meta.AgentSessionID,
		Cwd:       meta.Cwd,
	}), func(rec config.EarlierConversation) bool { return rec.ResumeID == "" })
}

// talkDoc says where a conversation is and when it last moved: by its files,
// or by the session's own clock where the agent keeps none.
func talkDoc(meta config.SessionMeta) sessionsearch.Doc {
	var ids, moved strings.Builder
	for _, rec := range talkRecords(meta) {
		ids.WriteString(rec.AdapterID + ":" + rec.ResumeID + " ")
		if path := cachedTranscriptPath(rec.AdapterID, rec.Cwd, rec.ResumeID); path != "" {
			if st, err := os.Stat(path); err == nil {
				fmt.Fprintf(&moved, "%d:%d ", st.ModTime().UnixNano(), st.Size())
				continue
			}
		}
		fmt.Fprintf(&moved, "%d ", lastWorkedIn(meta))
	}
	return sessionsearch.Doc{SessionID: meta.ID, Conversation: ids.String(), Moved: moved.String()}
}

// readTalk is a session's conversation: the chat's own copy where it has one,
// else its records. An agent that must be started to read one is, as long as
// starts lasts.
func (a *App) readTalk(meta config.SessionMeta, starts *int) ([]chat.Item, error) {
	if items := a.loadedChatItems(meta.ID); len(items) > 0 {
		return items, nil
	}
	recs := talkRecords(meta)
	parts := make([][]chat.Item, len(recs))
	for i, rec := range recs {
		provider, ok := a.chatProvider(rec.AdapterID)
		if !ok {
			continue
		}
		var err error
		if reader, ok := provider.(agentcli.RecordReader); ok {
			parts[i], err = reader.ReadChatRecord(rec.Cwd, rec.ResumeID)
		} else {
			if *starts <= 0 {
				return nil, sessionsearch.ErrLater
			}
			*starts--
			if meta.BotID != "" {
				rec.Cwd = a.chatCwd(meta)
			}
			// It says nothing both when there is nothing and when it can't tell.
			if parts[i], err = provider.LoadChatHistory(rec.Cwd, rec.ResumeID); err == nil && len(parts[i]) == 0 {
				err = errTalkUnread
			}
		}
		if err != nil {
			return nil, err
		}
	}
	return joinRecords(recs, parts), nil
}

// loadedChatItems is a chat's whole timeline, or nil while it is only part of
// it or the session is held in a terminal.
func (a *App) loadedChatItems(sessionID string) []chat.Item {
	a.historyMu.Lock()
	loaded := a.historyDone[sessionID]
	a.historyMu.Unlock()
	if !loaded || a.chat == nil || !a.isChatView(sessionID) || !a.chat.IsActive(sessionID) {
		return nil
	}
	return a.chat.Snapshot(sessionID).Items
}

// talkOf is what the user wrote and what the agent answered: not what the app
// or another agent sent in the user's place.
func talkOf(items []chat.Item) sessionsearch.Talk {
	var talk sessionsearch.Talk
	for _, it := range items {
		switch {
		case it.Kind == "assistant":
			talk.Replies = append(talk.Replies, it.Text)
		case it.Kind == "user" && !schedules.IsScheduledPrompt(it.Text) && !orchestrators.IsOrchestratorMessage(it.Text) &&
			!bots.IsInternalMessage(it.Text) && !bots.IsJobNews(it.Text) && !delegation.IsMessage(it.Text):
			// As it is shown: nobody searches for the id in a tag (messageSaying.ts reads it the same).
			talk.Prompts = append(talk.Prompts, prompttext.Readable(it.Text))
		}
	}
	return talk
}
