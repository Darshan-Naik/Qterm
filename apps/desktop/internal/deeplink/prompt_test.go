package deeplink

import (
	"net/url"
	"strings"
	"testing"
	"unicode/utf8"
)

func TestLongPromptIsCutBetweenCharacters(t *testing.T) {
	long := "a" + strings.Repeat("é", MaxPromptChars)
	a, ok := Parse("qterm://new?path=/tmp&prompt=" + url.QueryEscape(long))
	if !ok {
		t.Fatal("link not parsed")
	}
	if n := utf8.RuneCountInString(a.Prompt); n != MaxPromptChars || !utf8.ValidString(a.Prompt) {
		t.Fatalf("got %d characters, valid %v", n, utf8.ValidString(a.Prompt))
	}
}
