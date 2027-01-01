//go:build !engine

package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"qterm/internal/hostlink"
	"strconv"
	"strings"
	"sync"
	"time"
)

// How the page in the app's window calls the engine: through Wails' bindings.

// runtimePath is where a window's calls arrive.
const runtimePath = "/wails/runtime"

// callRequest is a window's call, as it comes in.
type callRequest struct {
	Object *int `json:"object"`
	Method *int `json:"method"`
	Args   struct {
		MethodName string            `json:"methodName"`
		MethodID   uint32            `json:"methodID"`
		Args       []json.RawMessage `json:"args"`
	} `json:"args"`
}

// callBodyMax is more than a window's call may be.
const callBodyMax = 128 << 20

// routeCalls stands before the app's own handling of a window's calls, and
// sends those about something on a machine there. With no machines it only
// looks whether there are any.
func (a *App) routeCalls(next http.Handler) http.Handler {
	methods := hostlink.MethodsOf(a).Numbers(boundName)
	parts := &callParts{}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != runtimePath || r.Method != http.MethodPost || a.machines == nil || !a.machines.Any() {
			next.ServeHTTP(w, r)
			return
		}
		body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, callBodyMax))
		if err != nil {
			http.Error(w, err.Error(), http.StatusRequestEntityTooLarge)
			return
		}
		if body, err = parts.whole(r.Header, body); err != nil {
			http.Error(w, err.Error(), http.StatusUnprocessableEntity)
			return
		} else if body == nil {
			w.WriteHeader(http.StatusOK)
			return
		}
		here := func(w http.ResponseWriter, body []byte) {
			r2 := r.Clone(r.Context())
			r2.Body = io.NopCloser(bytes.NewReader(body))
			r2.ContentLength = int64(len(body))
			r2.Header.Del(chunkIDHeader)
			next.ServeHTTP(w, r2)
		}
		var call callRequest
		if json.Unmarshal(body, &call) != nil || call.Object == nil || *call.Object != 0 || call.Method == nil || *call.Method != 0 {
			here(w, body)
			return
		}
		method := call.Args.MethodName
		if method == "" {
			method = methods[call.Args.MethodID]
		} else {
			method = method[strings.LastIndexByte(method, '.')+1:]
		}
		// The window going away doesn't undo what it asked for.
		ctx := context.WithoutCancel(r.Context())
		if !a.machines.Concerns(method, call.Args.Args) {
			here(w, body)
			return
		}
		var failed *heldAnswer
		result, err := a.answerPage(ctx, method, call.Args.Args, func(args []json.RawMessage) (json.RawMessage, error) {
			var own json.RawMessage
			if own, failed = ask(here, withArgs(body, args)); failed != nil {
				return nil, errNotHere
			}
			return own, nil
		})
		if failed != nil {
			failed.copyTo(w)
			return
		}
		answerCall(w, result, err)
	})
}

var errNotHere = errors.New("this computer couldn't answer")

// withArgs is a call's body with other arguments.
func withArgs(body []byte, args []json.RawMessage) []byte {
	var whole map[string]json.RawMessage
	var inner map[string]json.RawMessage
	if json.Unmarshal(body, &whole) != nil || json.Unmarshal(whole["args"], &inner) != nil {
		return body
	}
	inner["args"], _ = json.Marshal(args)
	whole["args"], _ = json.Marshal(inner)
	out, err := json.Marshal(whole)
	if err != nil {
		return body
	}
	return out
}

func answerCall(w http.ResponseWriter, result json.RawMessage, err error) {
	w.Header().Set("Content-Type", "application/json")
	if err != nil {
		w.WriteHeader(http.StatusUnprocessableEntity)
		raw, _ := json.Marshal(map[string]string{"message": err.Error(), "kind": "RuntimeError"})
		_, _ = w.Write(raw)
		return
	}
	if len(result) == 0 {
		result = json.RawMessage("null")
	}
	_, _ = w.Write(result)
}

// heldAnswer is this computer's own answer, kept to add to.
type heldAnswer struct {
	header http.Header
	status int
	body   bytes.Buffer
}

func (h *heldAnswer) Header() http.Header         { return h.header }
func (h *heldAnswer) WriteHeader(status int)      { h.status = status }
func (h *heldAnswer) Write(p []byte) (int, error) { return h.body.Write(p) }

func (h *heldAnswer) copyTo(w http.ResponseWriter) {
	for k, v := range h.header {
		w.Header()[k] = v
	}
	w.WriteHeader(h.status)
	_, _ = w.Write(h.body.Bytes())
}

func ask(here func(http.ResponseWriter, []byte), body []byte) (json.RawMessage, *heldAnswer) {
	held := &heldAnswer{header: http.Header{}, status: http.StatusOK}
	here(held, body)
	if held.status != http.StatusOK {
		return nil, held
	}
	return held.body.Bytes(), nil
}

// A call too large for one request comes in parts.
const (
	chunkIDHeader    = "X-Wails-Chunk-Id"
	chunkIndexHeader = "X-Wails-Chunk-Index"
	chunkTotalHeader = "X-Wails-Chunk-Total"
	maxCallParts     = 1024
	partsKeptFor     = time.Minute
)

type callParts struct {
	mu      sync.Mutex
	waiting map[string]*partCall
}

type partCall struct {
	parts [][]byte
	got   int
	at    time.Time
}

// whole is the call once all its parts are in, nil until then.
func (c *callParts) whole(h http.Header, body []byte) ([]byte, error) {
	id := h.Get(chunkIDHeader)
	if id == "" {
		return body, nil
	}
	total, err := strconv.Atoi(h.Get(chunkTotalHeader))
	index, err2 := strconv.Atoi(h.Get(chunkIndexHeader))
	if err != nil || err2 != nil || total < 1 || total > maxCallParts || index < 0 || index >= total {
		return nil, errBadPart
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	now := time.Now()
	for k, p := range c.waiting {
		if now.Sub(p.at) > partsKeptFor {
			delete(c.waiting, k)
		}
	}
	p := c.waiting[id]
	if p == nil {
		p = &partCall{parts: make([][]byte, total)}
		if c.waiting == nil {
			c.waiting = map[string]*partCall{}
		}
		c.waiting[id] = p
	}
	if len(p.parts) != total {
		return nil, errBadPart
	}
	p.at = now
	if p.parts[index] == nil {
		p.got++
	}
	p.parts[index] = body
	if p.got < total {
		return nil, nil
	}
	delete(c.waiting, id)
	return bytes.Join(p.parts, nil), nil
}
