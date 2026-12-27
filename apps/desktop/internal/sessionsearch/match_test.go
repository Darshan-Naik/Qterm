package sessionsearch

import (
	"strings"
	"testing"
	"unicode/utf16"
)

func findIn(t *testing.T, typed, text string, typos bool) (match, bool) {
	t.Helper()
	q, ok := ParseQuery(typed)
	if !ok {
		t.Fatalf("nothing to look for in %q", typed)
	}
	return q.find(text, Fold(text), typos)
}

func TestFind(t *testing.T) {
	for _, tc := range []struct {
		name, typed, text string
		typos, want       bool
	}{
		{"whole word", "login", "the Login test", false, true},
		{"start of a word", "log", "the login test", false, true},
		{"short middle", "ogi", "the login test", false, false},
		{"longer middle", "ogin", "the login test", false, true},
		{"camelCase start", "err", "a parseErr here", false, true},
		{"every word needed", "login billing", "the login test", false, false},
		{"any order", "test login", "the login test", false, true},
		{"too far apart", "login test", "login " + strings.Repeat("x ", 200) + "test", false, false},
		{"typo not asked for", "lgoin", "the login test", false, false},
		{"swapped", "lgoin", "the login test", true, true},
		{"missing letter", "refctor", "refactor it", true, true},
		{"extra letter", "refacttor", "refactor it", true, true},
		{"wrong letter", "refaxtor", "refactor it", true, true},
		{"two slips", "rexaxtor", "refactor it", true, false},
		{"first letter must be right", "nogin", "login", true, false},
		{"short words aren't guessed at", "tset", "test", true, false},
		{"phrase", `"login test"`, "the login test", false, true},
		{"phrase still being typed", `"login te`, "the login test", false, true},
		{"phrase isn't words", `"test login"`, "the login test", true, false},
		{"typographic quotes", "don't", Plain("I don’t know"), false, true},
		{"other scripts", "ПРИВЕТ", "ну привет, мир", false, true},
		{"length-changing case", "istanbul", "İzmir and İstanbul", false, false},
	} {
		if _, got := findIn(t, tc.typed, tc.text, tc.typos); got != tc.want {
			t.Errorf("%s: %q in %q = %v", tc.name, tc.typed, tc.text, got)
		}
	}
	for _, typed := range []string{"", "  ", "...", `"`} {
		if _, ok := ParseQuery(typed); ok {
			t.Errorf("%q asked for something", typed)
		}
	}
}

func TestFindPrefersTogether(t *testing.T) {
	text := "flaky, and a login test. Later: the flaky login again"
	m, ok := findIn(t, "flaky login", text, false)
	if !ok || text[m.start:m.end] != "flaky login" {
		t.Fatalf("got %+v", m)
	}
	apart, _ := findIn(t, "flaky login", "flaky and then a login", false)
	if apart.score >= m.score {
		t.Fatalf("apart %v, together %v", apart.score, m.score)
	}
}

func TestFoldKeepsPositions(t *testing.T) {
	for _, text := range []string{"abc", "ABC déJÀ", "İstanbul ẞ K", "bad \xff byte A"} {
		if folded := Fold(text); len(folded) != len(text) {
			t.Errorf("%q folds to %q", text, folded)
		}
	}
}

func TestSnippetMarksWhatMatched(t *testing.T) {
	text := strings.Repeat("before ", 20) + "😀\n\n  the login 😀 test " + strings.Repeat("after ", 60)
	m, ok := findIn(t, "login test", text, false)
	if !ok {
		t.Fatal("no match")
	}
	out, indexes := snippet(text, m)
	units := utf16.Encode([]rune(out))
	var marked []uint16
	for _, i := range indexes {
		marked = append(marked, units[i])
	}
	if got := string(utf16.Decode(marked)); got != "logintest" {
		t.Fatalf("marked %q in %q", got, out)
	}
	if strings.ContainsAny(out, "\n") || strings.Contains(out, "  ") || !strings.HasPrefix(out, "…") || !strings.HasSuffix(out, "…") {
		t.Fatalf("snippet %q", out)
	}
}

func TestJumpTarget(t *testing.T) {
	plain := "the login test"
	m, _ := findIn(t, "login test", plain, false)
	if got := jumpTarget(plain, m); got != "login test" {
		t.Fatalf("got %q", got)
	}
	styled := "the **login** test"
	m, _ = findIn(t, "login test", styled, false)
	if got := jumpTarget(styled, m); got != "login" {
		t.Fatalf("got %q", got)
	}
}
