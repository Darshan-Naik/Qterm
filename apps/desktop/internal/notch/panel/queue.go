package panel

import "sync"

// queue runs functions one at a time, in order, without making the caller
// wait. It has a goroutine only while there is something to run.
type queue struct {
	mu      sync.Mutex
	pending []func()
	running bool
}

func (q *queue) do(fn func()) {
	q.mu.Lock()
	defer q.mu.Unlock()
	q.pending = append(q.pending, fn)
	if !q.running {
		q.running = true
		go q.drain()
	}
}

func (q *queue) drain() {
	for {
		q.mu.Lock()
		if len(q.pending) == 0 {
			q.running = false
			q.mu.Unlock()
			return
		}
		fn := q.pending[0]
		q.pending = q.pending[1:]
		q.mu.Unlock()
		fn()
	}
}
