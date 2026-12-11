package browser

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"strconv"
	"sync"
	"time"
)

// EvalBridge receives JSON results from JS injected into tab webviews.
// External pages POST here because ExecJS cannot return values directly.
type EvalBridge struct {
	mu      sync.Mutex
	pending map[string]chan evalResult
	ln      net.Listener
	addr    string // host:port reachable from webviews
}

type evalResult struct {
	ID    string          `json:"id"`
	OK    bool            `json:"ok"`
	Value json.RawMessage `json:"value"`
	Error string          `json:"error"`
}

// StartEvalBridge listens on 127.0.0.1:0 and serves /eval-result.
func StartEvalBridge() (*EvalBridge, error) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return nil, err
	}
	b := &EvalBridge{
		pending: make(map[string]chan evalResult),
		ln:      ln,
		addr:    ln.Addr().String(),
	}
	mux := http.NewServeMux()
	mux.HandleFunc("/eval-result", b.handleResult)
	go func() {
		_ = http.Serve(ln, mux)
	}()
	return b, nil
}

// Addr returns host:port for callback URLs.
func (b *EvalBridge) Addr() string {
	if b == nil {
		return ""
	}
	return b.addr
}

// CallbackURL is what injected scripts POST to.
func (b *EvalBridge) CallbackURL() string {
	if b == nil || b.addr == "" {
		return ""
	}
	return "http://" + b.addr + "/eval-result"
}

// Close stops the listener.
func (b *EvalBridge) Close() {
	if b == nil || b.ln == nil {
		return
	}
	_ = b.ln.Close()
}

func (b *EvalBridge) handleResult(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Set("Access-Control-Allow-Methods", "POST, OPTIONS")
	w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	var result evalResult
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16<<20)).Decode(&result); err != nil {
		http.Error(w, "invalid body", http.StatusBadRequest)
		return
	}
	b.mu.Lock()
	ch, ok := b.pending[result.ID]
	if ok {
		delete(b.pending, result.ID)
	}
	b.mu.Unlock()
	if ok {
		ch <- result
	}
	w.WriteHeader(http.StatusNoContent)
}

// Run wraps body, registers the pending id, calls exec(script), then waits.
func (b *EvalBridge) Run(body string, timeout time.Duration, exec func(script string)) (json.RawMessage, error) {
	if b == nil || b.addr == "" {
		return nil, fmt.Errorf("eval bridge is not ready")
	}
	if exec == nil {
		return nil, fmt.Errorf("eval executor is required")
	}
	if timeout <= 0 {
		timeout = 8 * time.Second
	}
	idBytes := make([]byte, 16)
	if _, err := rand.Read(idBytes); err != nil {
		return nil, err
	}
	id := hex.EncodeToString(idBytes)
	cb := b.CallbackURL()
	script := fmt.Sprintf(`(async () => {
  const __id = %s;
  const __url = %s;
  const __post = async (payload) => {
    try {
      await fetch(__url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        mode: "cors",
        keepalive: true,
      });
    } catch (e) {}
  };
  try {
    const __run = async () => {
%s
    };
    const __value = await __run();
    await __post({ id: __id, ok: true, value: __value === undefined ? null : __value });
  } catch (e) {
    await __post({ id: __id, ok: false, error: String(e && e.message ? e.message : e) });
  }
})();`, strconv.Quote(id), strconv.Quote(cb), body)

	ch := make(chan evalResult, 1)
	b.mu.Lock()
	b.pending[id] = ch
	b.mu.Unlock()
	defer func() {
		b.mu.Lock()
		delete(b.pending, id)
		b.mu.Unlock()
	}()

	exec(script)

	select {
	case result := <-ch:
		if !result.OK {
			msg := result.Error
			if msg == "" {
				msg = "javascript error"
			}
			return nil, fmt.Errorf("%s", msg)
		}
		if len(result.Value) == 0 {
			return json.RawMessage("null"), nil
		}
		return result.Value, nil
	case <-time.After(timeout):
		return nil, fmt.Errorf("timed out waiting for the page to respond")
	}
}
