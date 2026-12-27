package doodles

import (
	"encoding/json"
	"fmt"
	"html"
	"regexp"
	"strings"
	"time"
)

// Look is how a page is being shown.
type Look struct {
	Dark bool `json:"dark"`
	// Intro asks for its opening: once each time the app is started.
	Intro bool `json:"intro"`
	// Still is for a user with motion turned down: one frame, then nothing.
	Still bool `json:"still"`
}

// policy lets a page draw and that is all: everything it uses is inside it,
// and it can't reach the network, the disk or another page. The frame it runs
// in is sandboxed, so it can't reach the app either.
var policy = strings.Join([]string{
	"default-src 'none'",
	"script-src 'unsafe-inline' 'unsafe-eval' blob:",
	"style-src 'unsafe-inline'",
	"img-src data: blob:",
	"font-src data:",
	"media-src data: blob:",
	"connect-src data: blob:",
	"worker-src blob:",
	"form-action 'none'",
	"base-uri 'none'",
}, "; ")

// buildPage puts the policy and what the page is told (window.doodle) ahead of
// it. A click leaves the keyboard with the chat box, and a right-click is the
// app's to answer.
func buildPage(source, name string, look Look, now time.Time) string {
	facts, _ := json.Marshal(struct {
		Name      string `json:"name"`
		FirstName string `json:"firstName"`
		Look
	}{name, firstName(name), look})
	prelude := `<script>window.doodle=Object.freeze(` + string(facts) + `);` +
		`document.documentElement.dataset.theme=doodle.dark?'dark':'light';` +
		`addEventListener('mousedown',function(e){e.preventDefault()},true);` +
		`addEventListener('contextmenu',function(e){e.preventDefault();` +
		`parent.postMessage({doodle:'right-click',x:e.clientX,y:e.clientY},'*')},true)</script>`
	return `<!doctype html><meta charset="utf-8">` +
		`<meta http-equiv="Content-Security-Policy" content="` + policy + `">` +
		prelude + fillPage(source, wordsFor(name, now))
}

func firstName(name string) string {
	if fields := strings.Fields(name); len(fields) > 0 {
		return fields[0]
	}
	return ""
}

func greeting(hour int) string {
	switch {
	case hour >= 5 && hour < 12:
		return "Good morning"
	case hour >= 12 && hour < 17:
		return "Good afternoon"
	default:
		return "Good evening"
	}
}

// wordsFor is what the {{words}} in a page or a headline stand for. They are
// filled in on the user's own Mac, so nobody else learns who read it.
func wordsFor(name string, now time.Time) map[string]string {
	now = now.Local()
	return map[string]string{
		"name":      orThere(name),
		"firstname": orThere(firstName(name)),
		"greeting":  greeting(now.Hour()),
		"time":      now.Format("3:04 PM"),
		"date":      now.Format("2 January"),
		"day":       now.Format("Monday"),
	}
}

// orThere keeps "Happy New Year, {{firstName}}" a sentence for someone the app
// has no name for.
func orThere(name string) string {
	if name == "" {
		return "there"
	}
	return name
}

var (
	placeholder = regexp.MustCompile(`\{\{\s*([A-Za-z]+)\s*\}\}`)
	scriptBlock = regexp.MustCompile(`(?is)<script\b.*?</script>`)
)

func fill(text string, words map[string]string, escape func(string) string) string {
	return placeholder.ReplaceAllStringFunc(text, func(whole string) string {
		value, ok := words[strings.ToLower(placeholder.FindStringSubmatch(whole)[1])]
		if !ok {
			return whole
		}
		return escape(value)
	})
}

// fillText is for a line the app itself shows.
func fillText(text string, words map[string]string) string {
	return fill(text, words, func(v string) string { return v })
}

// inScript escapes for inside any kind of quotes, and so that a name can't end
// the script.
func inScript(value string) string {
	quoted, _ := json.Marshal(value)
	var out strings.Builder
	for _, r := range string(quoted[1 : len(quoted)-1]) {
		if strings.ContainsRune("'`$", r) {
			fmt.Fprintf(&out, `\u%04x`, r)
		} else {
			out.WriteRune(r)
		}
	}
	return out.String()
}

// fillPage fills a page's words, which are escaped differently in its scripts.
func fillPage(source string, words map[string]string) string {
	var out strings.Builder
	at := 0
	for _, span := range scriptBlock.FindAllStringIndex(source, -1) {
		out.WriteString(fill(source[at:span[0]], words, html.EscapeString))
		out.WriteString(fill(source[span[0]:span[1]], words, inScript))
		at = span[1]
	}
	out.WriteString(fill(source[at:], words, html.EscapeString))
	return out.String()
}
