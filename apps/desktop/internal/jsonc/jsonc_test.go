package jsonc

import (
	"reflect"
	"testing"
)

func TestUnmarshal(t *testing.T) {
	cases := map[string]any{
		`{"a": "http://x//y", /* c */ "b": [1,2,], // tail` + "\n}": map[string]any{"a": "http://x//y", "b": []any{1.0, 2.0}},
		`{"a": ",]", "q": "\"/*", }`:                                map[string]any{"a": ",]", "q": `"/*`},
		`[1, /* last */ ] // no newline`:                            []any{1.0},
	}
	for in, want := range cases {
		var got any
		if err := Unmarshal([]byte(in), &got); err != nil {
			t.Fatalf("%s: %v", in, err)
		}
		if !reflect.DeepEqual(got, want) {
			t.Fatalf("%s: got %v", in, got)
		}
	}
	for _, broken := range []string{`"open`, `"open\`, `/* open`, `/`, `,`} {
		Strip([]byte(broken))
	}
}
