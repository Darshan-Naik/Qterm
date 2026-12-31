package chat

import (
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"
)

// What a request holds that the eye would miss: characters that can't be seen
// or that reorder the text around them, and words that read as something else.
// Found here once, so every surface that draws the request points out the same.

// OddText is one of them, as it appears in the request.
type OddText struct {
	Text string `json:"text"`
	// Label stands in for a character that can't be seen ("U+202E"). Empty for
	// a look-alike, which is drawn as its own text and pointed out.
	Label string `json:"label,omitempty"`
	// Note says what it is.
	Note string `json:"note"`
}

var bidiNames = map[rune]string{
	0x061c: "Arabic letter mark", 0x200e: "Left-to-right mark", 0x200f: "Right-to-left mark",
	0x202a: "Left-to-right embedding", 0x202b: "Right-to-left embedding", 0x202c: "Pop directional formatting",
	0x202d: "Left-to-right override", 0x202e: "Right-to-left override", 0x2066: "Left-to-right isolate",
	0x2067: "Right-to-left isolate", 0x2068: "First strong isolate", 0x2069: "Pop directional isolate",
}

var hiddenNames = map[rune]string{
	0x0000: "Null", 0x0007: "Bell", 0x0008: "Backspace", 0x000b: "Vertical tab", 0x000c: "Form feed",
	0x001b: "Escape", 0x007f: "Delete", 0x0085: "Next line",
	0x00a0: "Non-breaking space", 0x1680: "Ogham space mark", 0x2028: "Line separator",
	0x2029: "Paragraph separator", 0x202f: "Narrow no-break space", 0x205f: "Medium mathematical space",
	0x2800: "Braille pattern blank", 0x3000: "Ideographic space",
	0x00ad: "Soft hyphen", 0x034f: "Combining grapheme joiner", 0x180e: "Mongolian vowel separator",
	0x200b: "Zero-width space", 0x200c: "Zero-width non-joiner", 0x200d: "Zero-width joiner",
	0x2060: "Word joiner", 0xfeff: "Byte order mark",
}

// hiddenRune is what a character that can't be seen for what it is should be
// drawn as, or false for one that can.
func hiddenRune(r rune) (OddText, bool) {
	code := fmt.Sprintf("U+%04X", r)
	mark := func(fallback string) (OddText, bool) {
		name := bidiNames[r]
		if name == "" {
			name = hiddenNames[r]
		}
		if name == "" {
			name = fallback
		}
		return OddText{Text: string(r), Label: code, Note: name + " (" + code + ")"}, true
	}
	switch {
	case r == '\n' || r == ' ' || (r > ' ' && r < 0x7f):
		return OddText{}, false
	case r == '\t':
		return OddText{Text: "\t", Label: "TAB", Note: "Tab (U+0009)"}, true
	case r == '\r':
		return OddText{Text: "\r", Label: "CR", Note: "Carriage return (U+000D)"}, true
	case unicode.IsControl(r):
		return mark("Control character")
	case r == 0x2800 || unicode.IsSpace(r) || unicode.Is(unicode.White_Space, r):
		return mark("Unusual space")
	case unicode.In(r, unicode.Cf, unicode.Other_Default_Ignorable_Code_Point, unicode.Variation_Selector):
		return mark("Invisible character")
	}
	return OddText{}, false
}

// scripts are the alphabets told apart. Chinese, Japanese and Korean writing
// mix their own in one word as a matter of course, so those count as one.
var scripts = []struct {
	name   string
	tables []*unicode.RangeTable
}{
	{"Latin", []*unicode.RangeTable{unicode.Latin}},
	{"Cyrillic", []*unicode.RangeTable{unicode.Cyrillic}},
	{"Greek", []*unicode.RangeTable{unicode.Greek}},
	{"Armenian", []*unicode.RangeTable{unicode.Armenian}},
	{"Hebrew", []*unicode.RangeTable{unicode.Hebrew}},
	{"Arabic", []*unicode.RangeTable{unicode.Arabic}},
	{"Georgian", []*unicode.RangeTable{unicode.Georgian}},
	{"Cherokee", []*unicode.RangeTable{unicode.Cherokee}},
	{"Coptic", []*unicode.RangeTable{unicode.Coptic}},
	{"East Asian", []*unicode.RangeTable{unicode.Han, unicode.Hiragana, unicode.Katakana, unicode.Hangul, unicode.Bopomofo}},
}

func scriptOf(r rune) string {
	if !unicode.IsLetter(r) || unicode.Is(unicode.Common, r) {
		return ""
	}
	for _, s := range scripts {
		if unicode.In(r, s.tables...) {
			return s.name
		}
	}
	return "another script"
}

// signNames are signs that pass for an ASCII one a shell or an address gives
// meaning to.
var signNames = map[rune]string{
	0x037e: "Greek question mark, looks like ;",
	0x2024: "One dot leader, looks like .",
	0x2044: "Fraction slash, looks like /",
	0x2215: "Division slash, looks like /",
	0xa789: "Modifier letter colon, looks like :",
}

func signNote(r rune) string {
	switch {
	case r >= 0xff01 && r <= 0xff5e:
		return "Fullwidth form, looks like " + string(r-0xfee0)
	case (r >= 0x0334 && r <= 0x0338) || (r >= 0x20d0 && r <= 0x20ff && r != 0x20e3):
		return "Mark drawn over the letter before it"
	}
	return signNames[r]
}

func isWordRune(r rune) bool {
	return unicode.IsLetter(r) || unicode.IsMark(r) || unicode.IsNumber(r)
}

// joinsEmoji: the character at i only shapes the emoji it stands in, as
// ordinary writing does.
func joinsEmoji(text string, i int, r rune) bool {
	const variation, joiner = 0xfe0f, 0x200d
	if r != variation && r != joiner {
		return false
	}
	before := strings.TrimRight(text[:i], string(rune(variation)))
	prev, _ := utf8.DecodeLastRuneInString(before)
	symbol := func(r rune) bool {
		return unicode.In(r, unicode.So, unicode.Sk, unicode.Sm) || r == 0x203c || r == 0x2049
	}
	if !symbol(prev) {
		return false
	}
	if r == variation {
		return true
	}
	next, _ := utf8.DecodeRuneInString(text[i+utf8.RuneLen(r):])
	return symbol(next)
}

// oddFinder gathers what is odd over all of a request's text, each once.
type oddFinder struct {
	found []OddText
	seen  map[string]bool
}

func (f *oddFinder) add(o OddText) {
	if f.seen[o.Text] {
		return
	}
	if f.seen == nil {
		f.seen = map[string]bool{}
	}
	f.seen[o.Text] = true
	f.found = append(f.found, o)
}

// text looks through one piece of text. In a file's own lines a tab and a
// Windows line ending are how files are written, not something slipped in.
func (f *oddFinder) text(s string, file bool) {
	plain := true
	for i := 0; i < len(s); i++ {
		if c := s[i]; c >= 0x7f || (c < ' ' && c != '\n' && !(file && c == '\t')) {
			plain = false
			break
		}
	}
	if plain {
		return
	}
	word := -1
	for i, r := range s {
		if isWordRune(r) {
			if word < 0 {
				word = i
			}
		} else if word >= 0 {
			f.word(s[word:i])
			word = -1
		}
		if r == utf8.RuneError || (file && (r == '\t' || (r == '\r' && strings.HasPrefix(s[i+1:], "\n")))) {
			continue
		}
		if mark, hidden := hiddenRune(r); hidden {
			if !joinsEmoji(s, i, r) {
				f.add(mark)
			}
		} else if note := signNote(r); note != "" && !isWordRune(r) {
			f.add(OddText{Text: string(r), Note: note})
		}
	}
	if word >= 0 {
		f.word(s[word:])
	}
}

func (f *oddFinder) word(w string) {
	var in []string
	sign := ""
	for _, r := range w {
		if r < utf8.RuneSelf && !unicode.IsLetter(r) {
			continue
		}
		if s := scriptOf(r); s != "" && !slices.Contains(in, s) {
			in = append(in, s)
		}
		if sign == "" {
			sign = signNote(r)
		}
	}
	switch {
	case len(in) > 1:
		f.add(OddText{Text: w, Note: "Mixes " + strings.Join(in, " and ") + " letters"})
	case sign != "":
		f.add(OddText{Text: w, Note: sign})
	}
}

// fileTextFields hold the lines of a file rather than something that is run.
var fileTextFields = map[string]bool{
	"old_string": true, "new_string": true, "oldText": true, "newText": true,
	"content": true, "new_source": true, "diff": true,
}

// value looks through every string inside a value, its keys too.
func (f *oddFinder) value(v any, file bool) {
	switch v := v.(type) {
	case nil, bool, float64, int, json.Number:
	case string:
		f.text(v, file)
	case []string:
		for _, s := range v {
			f.text(s, file)
		}
	case []any:
		for _, entry := range v {
			f.value(entry, file)
		}
	case map[string]any:
		for _, key := range sortedKeys(v) {
			f.text(key, false)
			f.value(v[key], file || fileTextFields[key])
		}
	default:
		// Anything typed, as the page will get it.
		b, err := json.Marshal(v)
		if err != nil {
			return
		}
		var plain any
		if json.Unmarshal(b, &plain) == nil {
			f.value(plain, file)
		}
	}
}

func sortedKeys(m map[string]any) []string {
	keys := make([]string, 0, len(m))
	for k := range m {
		keys = append(keys, k)
	}
	slices.Sort(keys)
	return keys
}
