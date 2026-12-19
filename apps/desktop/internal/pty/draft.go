package pty

import "unicode/utf8"

// Draft is what the user has typed into an agent's input box but not sent,
// rebuilt from their keystrokes, so a prompt the app sends can be slipped
// in around a half-typed draft instead of being glued onto it.
//
// Known is false once the user did something that can't be replayed
// faithfully (cursor keys, history recall, Tab completion, a multi-line
// paste). The text is then meaningless, and the only safe move is to wait
// for them to send or clear it.
type Draft struct {
	text  []byte
	known bool
}

func newDraft() Draft { return Draft{known: true} }

// Text is the draft as typed.
func (d *Draft) Text() string { return string(d.text) }

// Known reports whether the draft can be erased and retyped.
func (d *Draft) Known() bool { return d.known }

const (
	pasteStart = "\x1b[200~"
	pasteEnd   = "\x1b[201~"
	// Agent TUIs collapse long pastes into a placeholder chip that erasing
	// and retyping would not reproduce. Short single-line pastes land inline.
	maxInlinePaste = 200
)

func (d *Draft) reset() {
	d.text = d.text[:0]
	d.known = true
}

// Apply folds a chunk of the user's input into the draft. O(len(data)) and
// allocation-free unless the draft grows.
func (d *Draft) Apply(data []byte) {
	for i := 0; i < len(data); {
		if hasPrefixAt(data, i, pasteStart) {
			bodyStart := i + len(pasteStart)
			end := indexFrom(data, bodyStart, pasteEnd)
			bodyEnd, next := len(data), len(data)
			if end >= 0 {
				bodyEnd, next = end, end+len(pasteEnd)
			}
			body := data[bodyStart:bodyEnd]
			if bodyEnd-bodyStart > maxInlinePaste || hasLineBreak(body) {
				d.known = false
			} else {
				d.text = append(d.text, body...)
			}
			i = next
			continue
		}
		ch := data[i]
		if ch == 0x1b {
			n := escLen(data, i)
			seq := data[i : i+n]
			i += n
			if isInert(seq) {
				continue
			}
			// Esc on an empty box is an interrupt, not an edit.
			if n == 1 && d.known && len(d.text) == 0 {
				continue
			}
			d.known = false
			continue
		}
		i++
		switch {
		case ch == '\r' || ch == '\n':
			// A trailing backslash turns Enter into a newline, not a send.
			if len(d.text) > 0 && d.text[len(d.text)-1] == '\\' {
				d.known = false
				continue
			}
			d.reset()
		case ch == 0x03:
			// Ctrl+C on a non-empty box clears it.
			d.reset()
		case ch == 0x7f || ch == '\b':
			if len(d.text) > 0 {
				_, size := utf8.DecodeLastRune(d.text)
				d.text = d.text[:len(d.text)-size]
			}
		case ch < ' ':
			d.known = false
		default:
			d.text = append(d.text, ch)
		}
	}
}

// EraseSequence is one backspace per code point. Over-counts a multi-code-
// point emoji, but a backspace on an empty box is a no-op, while
// under-counting would leave a fragment for the prompt to merge with.
func (d *Draft) EraseSequence() []byte {
	n := utf8.RuneCount(d.text)
	out := make([]byte, n)
	for i := range out {
		out[i] = 0x7f
	}
	return out
}

// escLen is the length of the escape sequence at data[i]: CSI (arrows,
// Shift+Tab, focus reports), SS3 (application-mode arrows), or Esc + one
// character (Option+key). A lone trailing Esc is 1.
func escLen(data []byte, i int) int {
	if i+1 >= len(data) {
		return 1
	}
	switch data[i+1] {
	case '[':
		j := i + 2
		for j < len(data) && (isDigit(data[j]) || data[j] == ';' || data[j] == '?') {
			j++
		}
		for j < len(data) && data[j] >= 0x20 && data[j] <= 0x2f {
			j++
		}
		if j < len(data) && data[j] >= 0x40 && data[j] <= 0x7e {
			return j + 1 - i
		}
		return 2
	case 'O':
		if i+2 < len(data) && isLetter(data[i+2]) {
			return 3
		}
	}
	_, size := utf8.DecodeRune(data[i+1:])
	return 1 + size
}

// isInert: sequences that never touch the input text, focus in/out (agent
// CLIs turn focus reporting on) and Shift+Tab (mode cycling).
func isInert(seq []byte) bool {
	if len(seq) != 3 || seq[1] != '[' {
		return false
	}
	return seq[2] == 'I' || seq[2] == 'O' || seq[2] == 'Z'
}

func isDigit(c byte) bool  { return c >= '0' && c <= '9' }
func isLetter(c byte) bool { return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') }

func hasLineBreak(b []byte) bool {
	for _, c := range b {
		if c == '\r' || c == '\n' {
			return true
		}
	}
	return false
}

func hasPrefixAt(data []byte, i int, prefix string) bool {
	if len(data)-i < len(prefix) {
		return false
	}
	for k := 0; k < len(prefix); k++ {
		if data[i+k] != prefix[k] {
			return false
		}
	}
	return true
}

func indexFrom(data []byte, from int, needle string) int {
	for i := from; i+len(needle) <= len(data); i++ {
		if hasPrefixAt(data, i, needle) {
			return i
		}
	}
	return -1
}
