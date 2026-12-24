package panel

import (
	"slices"
	"testing"
)

func TestQueueKeepsOrderAndNeverBlocks(t *testing.T) {
	var q queue
	gate := make(chan struct{})
	done := make(chan struct{})
	var got []int
	q.do(func() { <-gate })
	for i := range 50 {
		q.do(func() { got = append(got, i) })
	}
	q.do(func() { close(done) })
	close(gate)
	<-done
	if len(got) != 50 || !slices.IsSorted(got) {
		t.Fatalf("out of order: %v", got)
	}
	// It starts again after running dry.
	again := make(chan struct{})
	q.do(func() { close(again) })
	<-again
}
