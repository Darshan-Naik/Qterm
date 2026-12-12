package claude

import "encoding/json"

// The CLI's stream is loosely typed and grows fields every release, so it is
// read as plain JSON values through these accessors rather than structs that
// would need chasing on each version.

type jsonObj = map[string]any

func rec(v any) jsonObj {
	if m, ok := v.(map[string]any); ok && m != nil {
		return m
	}
	return jsonObj{}
}

func str(v any) string {
	s, _ := v.(string)
	return s
}

func arr(v any) []any {
	a, _ := v.([]any)
	return a
}

func num(v any) (float64, bool) {
	switch n := v.(type) {
	case float64:
		return n, true
	case int:
		return float64(n), true
	case int64:
		return float64(n), true
	case json.Number:
		f, err := n.Float64()
		return f, err == nil
	default:
		return 0, false
	}
}

func intOf(v any) int {
	n, _ := num(v)
	return int(n)
}

func isTrue(v any) bool {
	b, _ := v.(bool)
	return b
}
