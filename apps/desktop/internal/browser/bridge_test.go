package browser

import (
	"bytes"
	"encoding/json"
	"net/http"
	"testing"
	"time"
)

func TestEvalBridgeRun(t *testing.T) {
	b, err := StartEvalBridge()
	if err != nil {
		t.Fatal(err)
	}
	defer b.Close()

	raw, err := b.Run("return {hi: 1};", time.Second, func(script string) {
		// Pull the generated id from the script (`const __id = "...";`).
		start := bytes.Index([]byte(script), []byte(`const __id = "`))
		if start < 0 {
			t.Fatal("id missing")
		}
		start += len(`const __id = "`)
		end := bytes.IndexByte([]byte(script[start:]), '"')
		id := script[start : start+end]
		payload, _ := json.Marshal(map[string]any{
			"id": id, "ok": true, "value": map[string]any{"hi": 1},
		})
		go func() {
			time.Sleep(10 * time.Millisecond)
			resp, err := http.Post(b.CallbackURL(), "application/json", bytes.NewReader(payload))
			if err != nil {
				t.Errorf("post: %v", err)
				return
			}
			_ = resp.Body.Close()
		}()
	})
	if err != nil {
		t.Fatal(err)
	}
	var out map[string]any
	if err := json.Unmarshal(raw, &out); err != nil || out["hi"].(float64) != 1 {
		t.Fatalf("got %s %v", string(raw), err)
	}
}
