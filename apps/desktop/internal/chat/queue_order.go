package chat

import (
	"slices"
	"strings"
)

// What the user does with the messages waiting for a turn to end: put them in
// another order, group some to go as one prompt, take those apart again.

// inOrder puts a queue in the order asked for. One the asker didn't know of (it
// was queued meanwhile) goes at the end, and one that has gone since is no trouble.
func inOrder(queue []queuedPrompt, ids []string) []queuedPrompt {
	place := make(map[string]int, len(ids))
	for i, id := range ids {
		place[id] = i
	}
	at := func(q queuedPrompt) int {
		if i, ok := place[q.id]; ok {
			return i
		}
		return len(ids)
	}
	out := slices.Clone(queue)
	slices.SortStableFunc(out, func(a, b queuedPrompt) int { return at(a) - at(b) })
	return out
}

// canGroup: a command only runs as a prompt of its own, so it stays one.
func canGroup(text string) bool {
	return !strings.HasPrefix(strings.TrimSpace(text), "/")
}

func (q queuedPrompt) split() []queuedPrompt {
	if q.parts != nil {
		return q.parts
	}
	return []queuedPrompt{q}
}

// groupWithPrevious has one go with the one before it, as one plain prompt with a
// paragraph each.
func groupWithPrevious(queue []queuedPrompt, id string) []queuedPrompt {
	at := slices.IndexFunc(queue, func(q queuedPrompt) bool { return q.id == id })
	if at < 1 || !canGroup(queue[at].text) || !canGroup(queue[at-1].text) {
		return queue
	}
	whole := queuedPrompt{id: queue[at-1].id, parts: slices.Concat(queue[at-1].split(), queue[at].split())}
	var texts []string
	for _, part := range whole.parts {
		if text := strings.TrimSpace(part.text); text != "" {
			texts = append(texts, text)
		}
		whole.images = append(whole.images, part.images...)
	}
	whole.text = strings.Join(texts, "\n\n")
	return slices.Concat(queue[:at-1], []queuedPrompt{whole}, queue[at+1:])
}

// ungroup takes one made of several apart. The first keeps its id.
func ungroup(queue []queuedPrompt, id string) []queuedPrompt {
	at := slices.IndexFunc(queue, func(q queuedPrompt) bool { return q.id == id && q.parts != nil })
	if at < 0 {
		return queue
	}
	parts := make([]queuedPrompt, len(queue[at].parts))
	for i, part := range queue[at].parts {
		parts[i] = queuedPrompt{id: id, text: part.text, images: part.images}
		if i > 0 {
			parts[i].id = shortID()
		}
	}
	return slices.Concat(queue[:at], parts, queue[at+1:])
}

// ReorderQueue puts a session's queued messages in the order given.
func (m *Manager) ReorderQueue(sessionID string, ids []string) {
	m.changeQueue(sessionID, func(queue []queuedPrompt) []queuedPrompt { return inOrder(queue, ids) })
}

// GroupQueued has a queued message go with the one before it, or takes one made of
// several apart again.
func (m *Manager) GroupQueued(sessionID, id string, grouped bool) {
	m.changeQueue(sessionID, func(queue []queuedPrompt) []queuedPrompt {
		if grouped {
			return groupWithPrevious(queue, id)
		}
		return ungroup(queue, id)
	})
}

func (m *Manager) changeQueue(sessionID string, change func([]queuedPrompt) []queuedPrompt) {
	m.mu.Lock()
	c, ok := m.chats[sessionID]
	if !ok {
		m.mu.Unlock()
		return
	}
	c.queue = change(c.queue)
	st := m.metaLocked(c)
	m.mu.Unlock()
	m.emitMeta(sessionID, st)
}
