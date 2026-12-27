// Package sessionsearch finds sessions by what was said in them.
//
// A transcript is mostly tool output, megabytes for a few pages of talk, so
// what is searched is an index of the talk alone: the user's prompts and the
// agent's replies, per session. It is held in memory, which makes a search per
// keystroke cheap, and on disk, so a restart only reads the conversations that
// moved on since. What was said never goes anywhere else, the log included.
package sessionsearch

import (
	"cmp"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"unicode/utf8"

	"qterm/internal/fsx"
)

const (
	version = 1

	// maxMessage: one message past this is a pasted log; its start says what it is.
	maxMessage = 20_000
	// maxSide is how much of each side of one conversation is kept, latest first.
	maxSide = 512 << 10
	// MaxTotal is how much memory the whole index may take, latest sessions first.
	MaxTotal = 64 << 20

	maxHits = 40
)

// Talk is what was said in a conversation, oldest first.
type Talk struct {
	Prompts []string `json:"prompts"`
	Replies []string `json:"replies"`
}

// Doc is a session's conversation as it stands now.
type Doc struct {
	SessionID string
	// Conversation names the records it is in, and Moved changes whenever one
	// of them does. Neither needs the conversation read.
	Conversation string
	Moved        string
}

func (d Doc) stamp() string { return d.Conversation + "|" + d.Moved }

// Source is where in a session the words were found, best first: a session
// named after them beats one where the user asked about them, which beats one
// where the agent brought them up.
type Source string

const (
	SourceTitle  Source = "title"
	SourcePrompt Source = "prompt"
	SourceReply  Source = "reply"
)

func (s Source) rank() int {
	switch s {
	case SourceTitle:
		return 2
	case SourcePrompt:
		return 1
	}
	return 0
}

// Hit is one session found.
type Hit struct {
	SessionID string `json:"sessionId"`
	Source    Source `json:"source"`
	// Text is the session's name, or the words around the match.
	Text string `json:"text"`
	// Indexes are the characters of Text that matched.
	Indexes []int `json:"indexes"`
	// JumpTo is what to find in the conversation once it is open; "" for a name.
	JumpTo string `json:"jumpTo,omitempty"`
}

// Session is one to search in, whether or not its conversation is indexed.
type Session struct {
	ID   string
	Name string
	// At is when it was last worked in (unix ms).
	At int64
}

type message struct{ text, folded string }

type entry struct {
	conversation, stamp string
	prompts, replies    []message
}

type savedEntry struct {
	Version int    `json:"version"`
	Stamp   string `json:"stamp"`
	Talk
}

// Index is safe for concurrent use.
type Index struct {
	dir string
	// updating holds updates to one at a time: some agents have to be started
	// to be read. Searches never wait on it.
	updating sync.Mutex
	mu       sync.RWMutex
	entries  map[string]*entry
}

// New keeps the index's files in dir.
func New(dir string) *Index {
	return &Index{dir: dir, entries: map[string]*entry{}}
}

func (x *Index) path(sessionID string) string {
	return filepath.Join(x.dir, filepath.Base(sessionID)+".json")
}

func (x *Index) get(sessionID string) *entry {
	x.mu.RLock()
	defer x.mu.RUnlock()
	return x.entries[sessionID]
}

// ErrLater is a read put off: the session is left as it is, to be asked again.
var ErrLater = errors.New("not read now")

// Update brings one session up to date, and reports whether that changed what
// a search finds. read is only asked when the conversation moved, or always
// with force. When it fails it isn't asked again until something moves or the
// app restarts, unless the error is ErrLater.
func (x *Index) Update(doc Doc, force bool, read func() (Talk, error)) bool {
	x.updating.Lock()
	defer x.updating.Unlock()
	was := x.get(doc.SessionID)
	if !force {
		if was != nil && was.stamp == doc.stamp() {
			return false
		}
		if saved, ok := x.load(doc); ok {
			x.put(doc, saved)
			return true
		}
	}
	talk, err := read()
	if errors.Is(err, ErrLater) {
		return false
	}
	if err != nil {
		// Better what was there than nothing, but only of the same conversation.
		kept := &entry{conversation: doc.Conversation, stamp: doc.stamp()}
		if was != nil && was.conversation == doc.Conversation {
			kept.prompts, kept.replies = was.prompts, was.replies
		}
		x.mu.Lock()
		x.entries[doc.SessionID] = kept
		x.mu.Unlock()
		return false
	}
	talk = Talk{Prompts: latest(talk.Prompts), Replies: latest(talk.Replies)}
	x.save(doc, talk)
	x.put(doc, talk)
	return true
}

func (x *Index) load(doc Doc) (Talk, bool) {
	raw, err := os.ReadFile(x.path(doc.SessionID))
	if err != nil {
		return Talk{}, false
	}
	var saved savedEntry
	if json.Unmarshal(raw, &saved) != nil || saved.Version != version || saved.Stamp != doc.stamp() {
		return Talk{}, false
	}
	return saved.Talk, true
}

// save: a conversation can hold anything, so it is readable by the user alone.
// One that can't be written is read again after a restart.
func (x *Index) save(doc Doc, talk Talk) {
	raw, err := json.Marshal(savedEntry{Version: version, Stamp: doc.stamp(), Talk: talk})
	if err != nil || os.MkdirAll(x.dir, 0o700) != nil {
		return
	}
	_ = fsx.WriteFileAtomic(x.path(doc.SessionID), raw, 0o600)
}

func (x *Index) put(doc Doc, talk Talk) {
	e := &entry{
		conversation: doc.Conversation, stamp: doc.stamp(),
		prompts: messages(talk.Prompts), replies: messages(talk.Replies),
	}
	x.mu.Lock()
	x.entries[doc.SessionID] = e
	x.mu.Unlock()
}

func messages(texts []string) []message {
	out := make([]message, len(texts))
	for i, text := range texts {
		out[i] = message{text: text, folded: Fold(text)}
	}
	return out
}

// latest is the end of one side of a conversation, as much as is kept.
func latest(texts []string) []string {
	var out []string
	left := maxSide
	for i := len(texts) - 1; i >= 0 && left > 0; i-- {
		text := texts[i]
		if len(text) > maxMessage {
			end := maxMessage
			for !utf8.RuneStart(text[end]) {
				end--
			}
			// A copy, or the whole log stays in memory behind its start.
			text = strings.Clone(text[:end])
		}
		if text = strings.TrimSpace(Plain(text)); text == "" {
			continue
		}
		left -= len(text)
		out = append(out, text)
	}
	slices.Reverse(out)
	return out
}

// Size is how much memory a session's talk takes.
func (x *Index) Size(sessionID string) int {
	e := x.get(sessionID)
	if e == nil {
		return 0
	}
	size := 0
	for _, side := range [][]message{e.prompts, e.replies} {
		for _, m := range side {
			size += len(m.text)
			if m.folded != m.text {
				size += len(m.folded)
			}
		}
	}
	return size
}

// Forget drops a session, on disk too.
func (x *Index) Forget(sessionID string) {
	x.mu.Lock()
	delete(x.entries, sessionID)
	x.mu.Unlock()
	_ = os.Remove(x.path(sessionID))
}

// Keep drops every session but these, on disk too.
func (x *Index) Keep(sessionIDs map[string]bool) {
	x.mu.Lock()
	for id := range x.entries {
		if !sessionIDs[id] {
			delete(x.entries, id)
		}
	}
	x.mu.Unlock()
	files, _ := os.ReadDir(x.dir)
	for _, f := range files {
		if id, ok := strings.CutSuffix(f.Name(), ".json"); ok && !sessionIDs[id] {
			_ = os.Remove(filepath.Join(x.dir, f.Name()))
		}
	}
}

// Says reports whether a session's conversation, as it stands in doc, is
// indexed and has query in it as typed, ignoring case.
func (x *Index) Says(doc Doc, query string) bool {
	e := x.get(doc.SessionID)
	if e == nil || e.stamp != doc.stamp() {
		return false
	}
	query = Fold(Plain(query))
	has := func(m message) bool { return strings.Contains(m.folded, query) }
	return slices.ContainsFunc(e.prompts, has) || slices.ContainsFunc(e.replies, has)
}

type rankedHit struct {
	Hit
	score float64
	at    int64
}

// Search finds typed in the given sessions, best first.
func (x *Index) Search(typed string, sessions []Session) []Hit {
	query, ok := ParseQuery(typed)
	if !ok {
		return []Hit{}
	}
	found := make([]*rankedHit, len(sessions))
	var next atomic.Int64
	var wg sync.WaitGroup
	for range min(runtime.GOMAXPROCS(0), len(sessions)) {
		wg.Go(func() {
			for {
				i := int(next.Add(1)) - 1
				if i >= len(sessions) {
					return
				}
				found[i] = x.searchOne(query, sessions[i])
			}
		})
	}
	wg.Wait()
	ranked := slices.DeleteFunc(found, func(h *rankedHit) bool { return h == nil })
	slices.SortStableFunc(ranked, func(a, b *rankedHit) int {
		return cmp.Or(
			cmp.Compare(b.Source.rank(), a.Source.rank()),
			// Scores this close are the same match, and the more recent session wins.
			cmp.Compare(int(b.score*5+0.5), int(a.score*5+0.5)),
			cmp.Compare(b.at, a.at),
		)
	})
	hits := make([]Hit, 0, min(len(ranked), maxHits))
	for _, h := range ranked[:min(len(ranked), maxHits)] {
		hits = append(hits, h.Hit)
	}
	return hits
}

func (x *Index) searchOne(q Query, s Session) *rankedHit {
	name := Plain(s.Name)
	if m, ok := q.find(name, Fold(name), true); ok {
		text, indexes := snippet(name, match{end: len(name), spots: m.spots})
		return &rankedHit{Hit{SessionID: s.ID, Source: SourceTitle, Text: text, Indexes: indexes}, m.score, s.At}
	}
	e := x.get(s.ID)
	if e == nil {
		return nil
	}
	// A slip of the keys is forgiven in what the user wrote. Replies are long
	// enough to hold a near miss of most words, so there it has to be exact.
	source := SourcePrompt
	said, m, ok := best(e.prompts, q, true)
	if !ok {
		source = SourceReply
		if said, m, ok = best(e.replies, q, false); !ok {
			return nil
		}
	}
	text, indexes := snippet(said, m)
	return &rankedHit{Hit{SessionID: s.ID, Source: source, Text: text, Indexes: indexes, JumpTo: jumpTarget(said, m)}, m.score, s.At}
}

// best is the message that matches best; of equals, the latest.
func best(side []message, q Query, typos bool) (text string, m match, ok bool) {
	for i := len(side) - 1; i >= 0; i-- {
		if found, hit := q.find(side[i].text, side[i].folded, typos); hit && (!ok || found.score > m.score) {
			text, m, ok = side[i].text, found, true
		}
	}
	return text, m, ok
}
