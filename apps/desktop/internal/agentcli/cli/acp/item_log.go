package acp

import (
	"sync"

	"qterm/internal/chat"
)

// itemLog keeps items in the order they first came, each as last reported.
type itemLog struct {
	mu    sync.Mutex
	at    map[string]int
	items []chat.Item
}

func newItemLog() *itemLog { return &itemLog{at: map[string]int{}} }

func (l *itemLog) put(item chat.Item) {
	l.mu.Lock()
	defer l.mu.Unlock()
	if i, ok := l.at[item.ID]; ok {
		l.items[i] = item
		return
	}
	l.at[item.ID] = len(l.items)
	l.items = append(l.items, item)
}

func (l *itemLog) all() []chat.Item {
	l.mu.Lock()
	defer l.mu.Unlock()
	return append([]chat.Item{}, l.items...)
}
