// Package filecache remembers values derived from files on disk for as long as
// each file's modification time and byte size remain unchanged.
package filecache

import (
	"container/list"
	"os"
	"sync"
)

type entry[T any] struct {
	key     string
	mtimeNs int64
	size    int64
	value   T
}

// Cache is a concurrency-safe LRU cache keyed by file path and validated
// against os.Stat (mtime + size) on every lookup.
type Cache[T any] struct {
	mu      sync.Mutex
	maxSize int
	order   *list.List
	items   map[string]*list.Element
}

// New creates a file-derived LRU cache bounded to maxEntries entries.
func New[T any](maxEntries int) *Cache[T] {
	if maxEntries <= 0 {
		maxEntries = 1024
	}
	return &Cache[T]{
		maxSize: maxEntries,
		order:   list.New(),
		items:   make(map[string]*list.Element, min(maxEntries, 256)),
	}
}

// Get returns the cached value for path when its mtime and size still match;
// otherwise derive runs outside the lock and its result is stored. Returns
// ok=false when path cannot be stat'ed.
func (c *Cache[T]) Get(path string, derive func() (T, bool)) (val T, mtimeMs int64, ok bool) {
	var zero T
	st, err := os.Stat(path)
	if err != nil {
		c.Delete(path)
		return zero, 0, false
	}
	mtimeNs := st.ModTime().UnixNano()
	size := st.Size()
	ms := st.ModTime().UnixMilli()

	c.mu.Lock()
	if el, found := c.items[path]; found {
		e := el.Value.(*entry[T])
		if e.mtimeNs == mtimeNs && e.size == size {
			c.order.MoveToFront(el)
			v := e.value
			c.mu.Unlock()
			return v, ms, true
		}
	}
	c.mu.Unlock()

	derived, keep := derive()
	if !keep {
		return zero, ms, false
	}

	c.mu.Lock()
	if el, found := c.items[path]; found {
		e := el.Value.(*entry[T])
		e.mtimeNs = mtimeNs
		e.size = size
		e.value = derived
		c.order.MoveToFront(el)
	} else {
		el := c.order.PushFront(&entry[T]{
			key:     path,
			mtimeNs: mtimeNs,
			size:    size,
			value:   derived,
		})
		c.items[path] = el
		for c.order.Len() > c.maxSize {
			back := c.order.Back()
			if back == nil {
				break
			}
			c.order.Remove(back)
			delete(c.items, back.Value.(*entry[T]).key)
		}
	}
	c.mu.Unlock()
	return derived, ms, true
}

// Delete removes one path from the cache.
func (c *Cache[T]) Delete(path string) {
	c.mu.Lock()
	if el, ok := c.items[path]; ok {
		c.order.Remove(el)
		delete(c.items, path)
	}
	c.mu.Unlock()
}

// Clear drops all cached entries.
func (c *Cache[T]) Clear() {
	c.mu.Lock()
	c.order.Init()
	clear(c.items)
	c.mu.Unlock()
}
