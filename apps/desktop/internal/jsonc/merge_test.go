package jsonc

import (
	"reflect"
	"testing"
)

func TestMergeTouchesOnlyWhatDiffers(t *testing.T) {
	src := []byte(`{
  // picked by hand
  "zeta": 1,
  "permissions": {
    "deny": ["b", "a"], // keep
    "allow": ["x"]
  },
  "old": true,
  "alpha": 12345678901234567890
}
`)
	var have map[string]any
	if err := Unmarshal(src, &have); err != nil {
		t.Fatal(err)
	}
	have["permissions"].(map[string]any)["allow"] = []string{"x", "y"}
	delete(have, "old")
	out, err := Merge(src, have)
	if err != nil {
		t.Fatal(err)
	}
	want := `{
  // picked by hand
  "zeta": 1,
  "permissions": {
    "deny": ["b", "a"], // keep
    "allow": [
      "x",
      "y"
    ]
  },
  "alpha": 12345678901234567890
}
`
	if string(out) != want {
		t.Fatalf("got\n%s", out)
	}
	again, err := Merge(out, have)
	if err != nil || string(again) != want {
		t.Fatalf("a second merge changed it: %v\n%s", err, again)
	}
}

func TestMergeEdges(t *testing.T) {
	for name, c := range map[string]struct {
		src  string
		want any
		bad  bool
	}{
		"empty file":       {src: "", want: map[string]any{"a": map[string]any{"b": 1.0}}},
		"value to object":  {src: `{"a": 1}`, want: map[string]any{"a": map[string]any{"b": 1.0}}},
		"object to value":  {src: `{"a": {"b": 1}}`, want: map[string]any{"a": "x"}},
		"everything goes":  {src: `{"a": 1, "b": 2}`, want: map[string]any{}},
		"broken is kept":   {src: `{"a": `, want: map[string]any{"a": 1.0}, bad: true},
		"list is not ours": {src: `[1]`, want: map[string]any{"a": 1.0}, bad: true},
	} {
		t.Run(name, func(t *testing.T) {
			out, err := Merge([]byte(c.src), c.want)
			if c.bad {
				if err == nil {
					t.Fatalf("wrote over it: %s", out)
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			var got map[string]any
			if err := Unmarshal(out, &got); err != nil || !reflect.DeepEqual(got, c.want) {
				t.Fatalf("got %s (%v)", out, err)
			}
		})
	}
}
