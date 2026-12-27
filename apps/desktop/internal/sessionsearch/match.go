package sessionsearch

import (
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"
)

// What counts as a match in a conversation. Tighter than the fuzzy matching
// the pickers use: a name is a few words, a conversation is thousands, and
// letters scattered through one would "match" anything.
//
//   - Every word typed has to be there; in a message, near each other.
//   - A word matches the start of a word, or the middle of one once it is
//     long enough to mean something.
//   - One slip of the keys is forgiven in a longer word, where asked to.
//   - "in quotes" is the words exactly as typed, together.

const (
	qualityWhole  = 1.0
	qualityPrefix = 0.85
	qualityInside = 0.5
	qualityTypo   = 0.45
	togetherBonus = 0.4

	minInsideLength = 4
	minTypoLength   = 5
	// maxSpan is how far apart the words may be and still be about one thing.
	maxSpan = 240
	// maxSpots bounds how often one word is looked at in one text.
	maxSpots = 40

	snippetBefore = 40
	snippetLength = 180
	// maxJumpLength: a longer run is likely broken up by styling on the page.
	maxJumpLength = 80
)

// Query is what was typed, ready to match.
type Query struct {
	words  []string
	phrase string
}

type spot struct {
	start, end int
	quality    float64
}

// match is where in a text a query was found, best place first.
type match struct {
	score      float64
	start, end int
	spots      []spot
}

var straightQuotes = strings.NewReplacer("‘", "'", "’", "'", "“", `"`, "”", `"`)

// Plain is text with typographic quotes made straight, which nobody types.
func Plain(text string) string { return straightQuotes.Replace(text) }

// Fold lowers text and keeps its length, so a position in one is the same
// position in the other. text itself when there is nothing to lower.
func Fold(text string) string {
	at := 0
	for at < len(text) && text[at] < utf8.RuneSelf && (text[at] < 'A' || text[at] > 'Z') {
		at++
	}
	if at == len(text) {
		return text
	}
	var b strings.Builder
	b.Grow(len(text))
	b.WriteString(text[:at])
	for at < len(text) {
		r, size := utf8.DecodeRuneInString(text[at:])
		if low := unicode.ToLower(r); r != utf8.RuneError && utf8.RuneLen(low) == size {
			b.WriteRune(low)
		} else {
			b.WriteString(text[at : at+size])
		}
		at += size
	}
	if b.String() == text {
		return text
	}
	return b.String()
}

func isWordRune(r rune) bool { return unicode.IsLetter(r) || unicode.IsDigit(r) }

// ParseQuery reads what was typed; false when there is nothing to look for.
func ParseQuery(typed string) (Query, bool) {
	text := Fold(Plain(strings.Join(strings.Fields(typed), " ")))
	if quoted, ok := strings.CutPrefix(text, `"`); ok {
		if quoted = strings.TrimSpace(strings.TrimSuffix(quoted, `"`)); quoted != "" {
			return Query{phrase: quoted}, true
		}
	}
	words := slices.DeleteFunc(strings.Split(text, " "), func(w string) bool {
		return !strings.ContainsFunc(w, isWordRune)
	})
	return Query{words: words}, len(words) > 0
}

func isWordStart(text string, at int) bool {
	if at == 0 {
		return true
	}
	before, _ := utf8.DecodeLastRuneInString(text[:at])
	here, _ := utf8.DecodeRuneInString(text[at:])
	if !isWordRune(before) || !isWordRune(here) {
		return true
	}
	// camelCase
	return !unicode.IsUpper(before) && unicode.IsUpper(here)
}

func isWordEnd(text string, at int) bool {
	next, _ := utf8.DecodeRuneInString(text[at:])
	return at == len(text) || !isWordRune(next)
}

func exactSpots(text, folded, word string) []spot {
	var spots []spot
	inside := utf8.RuneCountInString(word) >= minInsideLength
	for from := 0; len(spots) < maxSpots; {
		i := strings.Index(folded[from:], word)
		if i < 0 {
			break
		}
		start, end := from+i, from+i+len(word)
		switch {
		case !isWordStart(text, start):
			if inside {
				spots = append(spots, spot{start, end, qualityInside})
			}
		case isWordEnd(folded, end):
			spots = append(spots, spot{start, end, qualityWhole})
		default:
			spots = append(spots, spot{start, end, qualityPrefix})
		}
		_, size := utf8.DecodeRuneInString(folded[start:])
		from = start + size
	}
	return spots
}

// isOneSlip: one letter wrong, missing, extra, or two swapped.
func isOneSlip(a, b []rune) bool {
	if len(a) > len(b) {
		a, b = b, a
	}
	if len(b)-len(a) > 1 {
		return false
	}
	i := 0
	for i < len(a) && a[i] == b[i] {
		i++
	}
	a, b = a[i:], b[i:]
	if len(a) < len(b) {
		return slices.Equal(a, b[1:])
	}
	if len(a) == 0 {
		return false
	}
	return slices.Equal(a[1:], b[1:]) ||
		len(a) > 1 && a[0] == b[1] && a[1] == b[0] && slices.Equal(a[2:], b[2:])
}

func typoSpots(folded, word string) []spot {
	want := []rune(word)
	if len(want) < minTypoLength || strings.ContainsFunc(word, func(r rune) bool { return !unicode.IsLetter(r) }) {
		return nil
	}
	var spots []spot
	for at := 0; at < len(folded) && len(spots) < maxSpots; {
		size := strings.IndexFunc(folded[at:], func(r rune) bool { return !unicode.IsLetter(r) })
		if size < 0 {
			size = len(folded) - at
		}
		if size == 0 {
			_, size = utf8.DecodeRuneInString(folded[at:])
			at += size
			continue
		}
		found := folded[at : at+size]
		// The first letter is the one people get right.
		if first, _ := utf8.DecodeRuneInString(found); first == want[0] && isOneSlip(want, []rune(found)) {
			spots = append(spots, spot{at, at + size, qualityTypo})
		}
		at += size
	}
	return spots
}

func distance(a, b spot) float64 {
	d := a.start - b.start
	if d < 0 {
		d = -d
	}
	return float64(d) - a.quality
}

// closest is the words nearest each other: for each place the scarcest word
// is, the closest place of every other.
func closest(perWord [][]spot) (match, bool) {
	scarcest := 0
	for i, spots := range perWord {
		if len(spots) < len(perWord[scarcest]) {
			scarcest = i
		}
	}
	var best match
	found := false
	for _, anchor := range perWord[scarcest] {
		m := match{start: anchor.start, end: anchor.end, spots: make([]spot, len(perWord))}
		together := len(perWord) > 1
		for i, spots := range perWord {
			near := anchor
			if i != scarcest {
				near = slices.MinFunc(spots, func(a, b spot) int {
					switch da, db := distance(a, anchor), distance(b, anchor); {
					case da < db:
						return -1
					case da > db:
						return 1
					}
					return 0
				})
			}
			m.spots[i] = near
			m.score += near.quality / float64(len(perWord))
			m.start, m.end = min(m.start, near.start), max(m.end, near.end)
			if i > 0 {
				if gap := near.start - m.spots[i-1].end; near.start <= m.spots[i-1].start || gap > 2 {
					together = false
				}
			}
		}
		if len(perWord) > 1 && m.end-m.start > maxSpan {
			continue
		}
		if together {
			m.score += togetherBonus
		}
		if !found || m.score > best.score || m.score == best.score && m.end-m.start < best.end-best.start {
			best, found = m, true
		}
	}
	return best, found
}

// find is where q is in a text. folded is Fold(text), kept by the caller so a
// long conversation is lowered once.
func (q Query) find(text, folded string, typos bool) (match, bool) {
	if q.phrase != "" {
		return closest([][]spot{exactSpots(text, folded, q.phrase)})
	}
	perWord := make([][]spot, len(q.words))
	for i, word := range q.words {
		spots := exactSpots(text, folded, word)
		if len(spots) == 0 && typos {
			spots = typoSpots(folded, word)
		}
		if len(spots) == 0 {
			return match{}, false
		}
		perWord[i] = spots
	}
	return closest(perWord)
}

// snippet is the words around a match on one line, and which of its
// characters matched, counted as the window counts them (UTF-16).
func snippet(text string, m match) (string, []int) {
	start := 0
	if m.start > snippetBefore {
		start = m.start - snippetBefore
		if space := strings.IndexByte(text[start:m.start], ' '); space >= 0 {
			start += space + 1
		}
		for !utf8.RuneStart(text[start]) {
			start++
		}
	}
	end := min(max(m.end, start+snippetLength), len(text))
	for end < len(text) && !utf8.RuneStart(text[end]) {
		end++
	}
	marked := func(at int) bool {
		return slices.ContainsFunc(m.spots, func(s spot) bool { return at >= s.start && at < s.end })
	}

	var out strings.Builder
	units, spaced := 0, true
	var indexes []int
	if start > 0 {
		out.WriteString("…")
		units++
	}
	for at, r := range text[start:end] {
		space := unicode.IsSpace(r)
		if space && spaced {
			continue
		}
		spaced = space
		if space {
			r = ' '
		}
		width := 1
		if r > 0xFFFF {
			width = 2
		}
		if marked(start + at) {
			for i := range width {
				indexes = append(indexes, units+i)
			}
		}
		out.WriteRune(r)
		units += width
	}
	if end < len(text) {
		out.WriteString("…")
	}
	return out.String(), indexes
}

// jumpTarget is what to look for on the page: one run of text as it stands,
// so nothing styling would break up.
func jumpTarget(text string, m match) string {
	if whole := text[m.start:m.end]; len(whole) <= maxJumpLength && !strings.ContainsAny(whole, "\n`*_[]") {
		return whole
	}
	return text[m.spots[0].start:m.spots[0].end]
}
