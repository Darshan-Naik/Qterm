package claude

import (
	"bufio"
	"encoding/json"
	"os"
	"slices"
	"time"
)

// A transcript is a log, not a list: each message names the one before it,
// so a rewound or abandoned branch stays in the file without being part of
// the conversation. Summarising starts a new chain in the same file (its
// root is a `compact_boundary` line) with what came before still ahead of
// it, so the whole conversation is the chain the agent goes on from, plus
// the chain it had when each summary was made.

// transcriptEntry is one recorded line that is part of a chain.
type transcriptEntry struct {
	Type              string          `json:"type"`
	Subtype           string          `json:"subtype"`
	UUID              string          `json:"uuid"`
	ParentUUID        string          `json:"parentUuid"`
	LogicalParentUUID string          `json:"logicalParentUuid"`
	IsSidechain       bool            `json:"isSidechain"`
	IsMeta            bool            `json:"isMeta"`
	IsCompactSummary  bool            `json:"isCompactSummary"`
	Timestamp         string          `json:"timestamp"`
	Compact           *compactMeta    `json:"compactMetadata"`
	Message           json.RawMessage `json:"message"`
	ToolUseResult     json.RawMessage `json:"toolUseResult"`
}

// compactMeta is what the agent notes about a summary.
type compactMeta struct {
	Trigger    string `json:"trigger"`
	PreTokens  int    `json:"preTokens"`
	PostTokens int    `json:"postTokens"`
	// Messages kept word for word through the summary: they stay where they
	// were in the file and belong after the anchor.
	Messages *struct {
		Anchor string   `json:"anchorUuid"`
		UUIDs  []string `json:"uuids"`
	} `json:"preservedMessages"`
	Segment *struct {
		Head   string `json:"headUuid"`
		Anchor string `json:"anchorUuid"`
		Tail   string `json:"tailUuid"`
	} `json:"preservedSegment"`
}

// isTurn is a message of the main conversation.
func (e transcriptEntry) isTurn() bool {
	return (e.Type == "user" || e.Type == "assistant") && !e.IsSidechain
}

// at is when it was written, epoch milliseconds; 0 when it doesn't say.
func (e transcriptEntry) at() int64 {
	t, err := time.Parse(time.RFC3339, e.Timestamp)
	if err != nil {
		return 0
	}
	return t.UnixMilli()
}

// summarises is the line where the agent replaced what came before with a
// summary. Any other boundary lets go of messages on purpose.
func (e transcriptEntry) summarises() bool {
	return e.Type == "system" && e.Subtype == "compact_boundary" && !e.IsSidechain &&
		e.Compact != nil && (e.Compact.Trigger == "auto" || e.Compact.Trigger == "manual")
}

// wholeConversation is a transcript from its first message.
type wholeConversation struct {
	messages []transcriptEntry
	// Messages the agent no longer has as they were said, only summarised.
	summarised map[string]bool
	// The sizes noted for each summary, by the summary message's id.
	summaries map[string]compactMeta
}

func readTranscript(path string) (wholeConversation, error) {
	f, err := os.Open(path)
	if err != nil {
		return wholeConversation{}, err
	}
	defer f.Close()
	var all []transcriptEntry
	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 0, 256*1024), 64*1024*1024)
	for sc.Scan() {
		var e transcriptEntry
		// A torn line is skipped; the rest still reads.
		if json.Unmarshal(sc.Bytes(), &e) == nil && isChained(e.Type) && e.UUID != "" {
			all = append(all, e)
		}
	}
	if err := sc.Err(); err != nil {
		return wholeConversation{}, err
	}
	return joinTranscript(all), nil
}

func isChained(kind string) bool {
	switch kind {
	case "user", "assistant", "system", "attachment", "progress":
		return true
	}
	return false
}

func joinTranscript(all []transcriptEntry) wholeConversation {
	parts := conversationChains(all, lastTurn(all))
	out := wholeConversation{summarised: map[string]bool{}, summaries: map[string]compactMeta{}}
	if len(parts) == 0 {
		return out
	}
	current := map[string]bool{}
	for _, i := range parts[len(parts)-1] {
		current[all[i].UUID] = true
	}
	boundaries := map[string]compactMeta{}
	// Messages kept word for word through a summary are in both parts.
	seen := map[string]bool{}
	for _, part := range parts {
		for _, i := range part {
			e := all[i]
			if e.summarises() {
				boundaries[e.UUID] = *e.Compact
			}
			if seen[e.UUID] || !e.isTurn() || e.IsMeta {
				continue
			}
			seen[e.UUID] = true
			if size, ok := boundaries[e.ParentUUID]; ok && e.IsCompactSummary {
				out.summaries[e.UUID] = size
			}
			if !current[e.UUID] {
				out.summarised[e.UUID] = true
			}
			out.messages = append(out.messages, e)
		}
	}
	return out
}

// lastTurn is the message the conversation goes on from, or -1.
func lastTurn(all []transcriptEntry) int {
	for i := len(all) - 1; i >= 0; i-- {
		if all[i].isTurn() {
			return i
		}
	}
	return -1
}

// conversationChains is the conversation that ends at leaf, as positions in
// all: one chain per stretch between summaries, oldest first, each from its
// first line to its last.
func conversationChains(all []transcriptEntry, leaf int) [][]int {
	var parts [][]int
	for leaf >= 0 {
		chain := chainTo(all, leaf)
		parts = append(parts, chain)
		root := chain[0]
		if !all[root].summarises() {
			break
		}
		before := all[:root]
		leaf = slices.IndexFunc(before, func(e transcriptEntry) bool {
			return e.UUID == all[root].LogicalParentUUID
		})
		if leaf < 0 {
			leaf = lastTurn(before)
		}
	}
	slices.Reverse(parts)
	return parts
}

// chainTo follows parents from leaf back to the chain's first line.
func chainTo(all []transcriptEntry, leaf int) []int {
	at := make(map[string]int, leaf+1)
	parent := make(map[string]string, leaf+1)
	for i, e := range all[:leaf+1] {
		at[e.UUID] = i
		parent[e.UUID] = e.ParentUUID
	}
	for _, e := range all[:leaf+1] {
		if e.summarises() {
			relinkPreserved(*e.Compact, parent)
		}
	}
	var chain []int
	seen := map[string]bool{}
	for id := all[leaf].UUID; id != "" && !seen[id]; id = parent[id] {
		i, ok := at[id]
		if !ok {
			break
		}
		seen[id] = true
		chain = append(chain, i)
	}
	slices.Reverse(chain)
	return chain
}

// relinkPreserved puts the messages a summary kept word for word after it,
// and whatever followed the summary after them.
func relinkPreserved(meta compactMeta, parent map[string]string) {
	var anchor string
	var kept []string
	switch {
	case meta.Messages != nil && len(meta.Messages.UUIDs) > 0:
		anchor, kept = meta.Messages.Anchor, meta.Messages.UUIDs
	case meta.Segment != nil:
		anchor = meta.Segment.Anchor
		for id := meta.Segment.Tail; id != "" && len(kept) <= len(parent); id = parent[id] {
			kept = append(kept, id)
			if id == meta.Segment.Head {
				break
			}
		}
		slices.Reverse(kept)
	}
	// Only when all of it is really there: a broken link would lose the rest.
	if anchor == "" || len(kept) == 0 {
		return
	}
	for _, id := range append([]string{anchor}, kept...) {
		if _, ok := parent[id]; !ok {
			return
		}
	}
	tail := kept[len(kept)-1]
	for id, p := range parent {
		if p == anchor && !slices.Contains(kept, id) {
			parent[id] = tail
		}
	}
	prev := anchor
	for _, id := range kept {
		parent[id] = prev
		prev = id
	}
}
