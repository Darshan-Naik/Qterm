package jsonc

import (
	"os"
	"path/filepath"
	"reflect"
	"testing"
)

func TestStrip(t *testing.T) {
	src := `{ // note
  "url": "https://a.dev//x", /* "gone": 1, */
  "list": [1, 2,],
}`
	var got map[string]any
	if err := Unmarshal([]byte(src), &got); err != nil {
		t.Fatal(err)
	}
	if got["url"] != "https://a.dev//x" || len(got["list"].([]any)) != 2 || got["gone"] != nil {
		t.Fatalf("%v", got)
	}
}

func TestSet(t *testing.T) {
	cases := []struct {
		name, src, want string
		path            []string
		value           any
	}{
		{"empty file", "", "{\n  \"a\": {\n    \"b\": 1\n  }\n}\n", []string{"a", "b"}, 1},
		{"empty object", "{}", "{\n  \"a\": 1\n}", []string{"a"}, 1},
		{
			"keeps comments and order",
			"{\n  // theme\n  \"z\": 1,\n  \"a\": 2 // last\n}\n",
			"{\n  // theme\n  \"z\": 1,\n  \"a\": 2,\n  \"s\": {\n    \"x\": true\n  } // last\n}\n",
			[]string{"s", "x"}, true,
		},
		{
			"adds to a section, after a trailing comma",
			"{\n\t\"s\": {\n\t\t\"x\": 1,\n\t},\n}",
			"{\n\t\"s\": {\n\t\t\"x\": 1,\n\t\t\"y\": 2\n\t},\n}",
			[]string{"s", "y"}, 2,
		},
		{"replaces only the value", `{"a": [1, 2], "b": 3}`, `{"a": "<x>", "b": 3}`, []string{"a"}, "<x>"},
		{"replaces what isn't an object", `{"a": null}`, "{\"a\": {\n    \"b\": 1\n  }}", []string{"a", "b"}, 1},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got, err := Set([]byte(c.src), c.value, c.path...)
			if err != nil {
				t.Fatal(err)
			}
			if string(got) != c.want {
				t.Fatalf("got\n%s\nwant\n%s", got, c.want)
			}
		})
	}
}

func TestDelete(t *testing.T) {
	cases := []struct {
		name, src, want string
		path            []string
	}{
		{"only one", "{\n  \"a\": 1\n}", "{\n}", []string{"a"}},
		{"first", "{\n  \"a\": 1,\n  \"b\": 2\n}", "{\n  \"b\": 2\n}", []string{"a"}},
		{"last", "{\n  \"a\": 1,\n  \"b\": 2\n}", "{\n  \"a\": 1\n}", []string{"b"}},
		{"middle", "{\n  \"a\": 1,\n  \"b\": 2,\n  \"c\": 3\n}", "{\n  \"a\": 1,\n  \"c\": 3\n}", []string{"b"}},
		{"nested", `{"s": {"x": {"y": 1}, "z": 2}}`, `{"s": { "z": 2}}`, []string{"s", "x"}},
		{"not there", `{"s": 1}`, `{"s": 1}`, []string{"t", "x"}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got, err := Delete([]byte(c.src), c.path...)
			if err != nil {
				t.Fatal(err)
			}
			if string(got) != c.want {
				t.Fatalf("got\n%s\nwant\n%s", got, c.want)
			}
		})
	}
}

func TestBrokenFileIsLeftAlone(t *testing.T) {
	path := filepath.Join(t.TempDir(), "c.json")
	const src = `{"a": `
	if err := os.WriteFile(path, []byte(src), 0o640); err != nil {
		t.Fatal(err)
	}
	err := EditFile(path, func(b []byte) ([]byte, error) { return Set(b, 1, "x") })
	if err == nil {
		t.Fatal("expected an error")
	}
	if b, _ := os.ReadFile(path); string(b) != src {
		t.Fatalf("file changed: %s", b)
	}
}

func TestEditFileKeepsModeAndLink(t *testing.T) {
	dir := t.TempDir()
	real := filepath.Join(dir, "real.json")
	link := filepath.Join(dir, "link.json")
	if err := os.WriteFile(real, []byte("{}"), 0o640); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(real, link); err != nil {
		t.Fatal(err)
	}
	if err := EditFile(link, func(b []byte) ([]byte, error) { return Set(b, 1, "x") }); err != nil {
		t.Fatal(err)
	}
	st, err := os.Lstat(link)
	if err != nil || st.Mode()&os.ModeSymlink == 0 {
		t.Fatal("link replaced")
	}
	if st, _ := os.Stat(real); st.Mode().Perm() != 0o640 {
		t.Fatalf("mode %v", st.Mode())
	}
}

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
