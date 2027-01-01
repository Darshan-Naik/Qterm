package core

import (
	"bytes"
	"encoding/json"
	"os"
)

// ReadJSONExact reads a JSON object as it is, numbers too, for one that is written
// back: nil when there is none.
func ReadJSONExact(path string) map[string]any {
	b, err := os.ReadFile(path)
	if err != nil {
		return nil
	}
	dec := json.NewDecoder(bytes.NewReader(b))
	dec.UseNumber()
	var out map[string]any
	if dec.Decode(&out) != nil {
		return nil
	}
	return out
}
