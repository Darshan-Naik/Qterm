package lsp

import (
	"reflect"
	"strings"
	"testing"
)

func TestDocumentsOpenAndCloseOnce(t *testing.T) {
	const uri = "file:///p/a%20b.ts"
	editor := func(method string) func(*documents) {
		return func(d *documents) { _ = d.notify("textDocument/"+method, didOpenParams(uri, "typescript", "")) }
	}
	borrow := func(d *documents) { d.borrow("file:///p/a%20b.ts", "typescript", "") }
	release := func(d *documents) { d.release(uri) }
	cases := []struct {
		name  string
		steps []func(*documents)
		want  string
	}{
		{"borrowed and given back", []func(*documents){borrow, release}, "didOpen didClose"},
		{"borrowed twice at once", []func(*documents){borrow, borrow, release, release}, "didOpen didClose"},
		{"borrowed while the editor has it", []func(*documents){editor("didOpen"), borrow, release}, "didOpen"},
		{"editor opens it while on loan", []func(*documents){borrow, editor("didOpen"), release, editor("didClose")}, "didOpen didClose didOpen didClose"},
		{"editor closes it while on loan", []func(*documents){editor("didOpen"), borrow, editor("didClose"), release}, "didOpen didClose"},
		{"closed without being open", []func(*documents){editor("didClose")}, ""},
		{"borrowed for a report while on loan", []func(*documents){borrow, func(d *documents) { d.borrowAnew(uri, "typescript", "") }, release, release}, "didOpen didClose didOpen didClose"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			sent := []string{}
			d := newDocuments(func(method string, _ interface{}) error {
				sent = append(sent, strings.TrimPrefix(method, "textDocument/"))
				return nil
			})
			for _, step := range tc.steps {
				step(d)
			}
			if want := strings.Fields(tc.want); !reflect.DeepEqual(sent, want) {
				t.Fatalf("sent %v, want %v", sent, want)
			}
		})
	}
}

func TestParseLocations(t *testing.T) {
	r := `{"start":{"line":1,"character":2},"end":{"line":1,"character":5}}`
	cases := map[string]int{
		`null`: 0,
		`{"uri":"file:///a%20b.ts","range":` + r + `}`:                                                1,
		`[{"uri":"file:///a%20b.ts","range":` + r + `}]`:                                              1,
		`[{"targetUri":"file:///a%20b.ts","targetRange":` + r + `,"targetSelectionRange":` + r + `}]`: 1,
		`[{"uri":"jdt://contents/x.class","range":` + r + `}]`:                                        0,
	}
	for raw, want := range cases {
		got := parseLocations([]byte(raw))
		if len(got) != want {
			t.Fatalf("%s: got %+v", raw, got)
		}
		if want == 1 && (got[0].Path != "/a b.ts" || got[0].Start != (Position{1, 2})) {
			t.Fatalf("%s: got %+v", raw, got[0])
		}
	}
}
