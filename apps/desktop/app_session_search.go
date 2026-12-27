package main

import (
	"context"
	"fmt"
	"os"
	"strings"
	"sync"
	"unicode/utf8"

	"qterm/internal/agentcli"
	"qterm/internal/fsx"
	"qterm/internal/sessionsearch"
)

// minConversationQuery: shorter than this and nearly every conversation
// contains it, so the scan would cost a lot to say nothing.
const minConversationQuery = 3

var (
	// conversationSearch is the sidebar search in flight; each new one stops
	// the last.
	conversationSearchMu     sync.Mutex
	conversationSearchCancel context.CancelFunc

	// transcriptPaths remembers where each conversation's file is, since
	// finding one can mean walking the agent's whole history. A remembered
	// path is checked on each use, so a moved or deleted file is looked up
	// again.
	transcriptPathsMu sync.Mutex
	transcriptPaths   = map[string]string{}
)

func cachedTranscriptPath(cli, cwd, id string) string {
	key := cli + "\x00" + id
	transcriptPathsMu.Lock()
	known := transcriptPaths[key]
	transcriptPathsMu.Unlock()
	if known != "" {
		if _, err := os.Stat(known); err == nil {
			return known
		}
	}
	path := agentcli.TranscriptPath(cli, cwd, id)
	transcriptPathsMu.Lock()
	if path == "" {
		delete(transcriptPaths, key)
	} else {
		transcriptPaths[key] = path
	}
	transcriptPathsMu.Unlock()
	return path
}

// SearchSessions finds the user's sessions (live and archived) by name, by
// what they asked and by what the agent said, best first.
func (a *App) SearchSessions(query string) []sessionsearch.Hit {
	sessions := a.talkSessions()
	in := make([]sessionsearch.Session, len(sessions))
	for i, meta := range sessions {
		in[i] = sessionsearch.Session{ID: meta.ID, Name: meta.Name, At: lastWorkedIn(meta)}
	}
	return a.sessionIndex().Search(query, in)
}

// SearchSessionConversations returns the ids of the app's sessions (live
// and archived) whose record mentions query anywhere, tool output included.
// The index answers for the talk; only the records of the rest are read.
// Conversations the app holds no session for are the history palette's to find.
func (a *App) SearchSessionConversations(query string) []string {
	query = strings.TrimSpace(query)
	if a.store == nil || utf8.RuneCountInString(query) < minConversationQuery {
		return []string{}
	}
	ctx, cancel := context.WithCancel(context.Background())
	conversationSearchMu.Lock()
	if conversationSearchCancel != nil {
		conversationSearchCancel()
	}
	conversationSearchCancel = cancel
	conversationSearchMu.Unlock()
	defer cancel()

	out := []string{}
	owners := map[string][]string{}
	files := make([]string, 0, 32)
	for _, meta := range a.store.Get().Sessions {
		if a.sessionIndex().Says(talkDoc(meta), query) {
			out = append(out, meta.ID)
			continue
		}
		for _, rec := range sessionRecords(meta) {
			if ctx.Err() != nil {
				return []string{}
			}
			path := cachedTranscriptPath(rec.cli, rec.cwd, rec.id)
			if path == "" {
				continue
			}
			if _, seen := owners[path]; !seen {
				files = append(files, path)
			}
			owners[path] = append(owners[path], meta.ID)
		}
	}
	hits := fsx.FilesContaining(ctx, files, query)
	if ctx.Err() != nil {
		return []string{}
	}
	seen := map[string]bool{}
	for _, path := range files {
		if !hits[path] {
			continue
		}
		for _, id := range owners[path] {
			if !seen[id] {
				seen[id] = true
				out = append(out, id)
			}
		}
	}
	return out
}

var (
	historySearchMu     sync.Mutex
	historySearchCancel context.CancelFunc
)

// searchHistoryConversations is the history palette's full-text pass: the
// sessions whose conversation mentions query that `found` doesn't hold yet.
// Each new search stops the one before.
func (a *App) searchHistoryConversations(query, cliID string, found []agentcli.AgentSession) []agentcli.AgentSession {
	query = strings.TrimSpace(query)
	if utf8.RuneCountInString(query) < minConversationQuery {
		return nil
	}
	ctx, cancel := context.WithCancel(context.Background())
	historySearchMu.Lock()
	if historySearchCancel != nil {
		historySearchCancel()
	}
	historySearchCancel = cancel
	historySearchMu.Unlock()
	defer cancel()

	have := make(map[string]bool, len(found))
	for _, s := range found {
		have[s.CLI+"\x00"+s.ID] = true
	}
	var out []agentcli.AgentSession
	for _, s := range agentcli.SearchConversations(ctx, query, cliID, 80) {
		if !have[s.CLI+"\x00"+s.ID] {
			out = append(out, s)
		}
	}
	return out
}

// DeleteAgentHistory erases one past conversation from the agent's own
// records. A conversation one of the app's sessions holds is deleted from
// that session instead.
func (a *App) DeleteAgentHistory(cliID, sessionID string) error {
	cliID, sessionID = strings.TrimSpace(cliID), strings.TrimSpace(sessionID)
	if cliID == "" || sessionID == "" {
		return fmt.Errorf("missing session")
	}
	if a.store != nil {
		for _, meta := range a.store.Get().Sessions {
			for _, rec := range sessionRecords(meta) {
				if rec.id == sessionID {
					return fmt.Errorf("this conversation is a session in the sidebar; delete it there")
				}
			}
		}
	}
	ok, err := agentcli.DeleteHistory(cliID, sessionID)
	if err != nil {
		return err
	}
	if !ok {
		return fmt.Errorf("nothing to delete for this session")
	}
	return nil
}
