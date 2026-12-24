// Package ansitext reads terminal output as plain text.
package ansitext

import "strings"

// SequenceLen is the length of the escape sequence data starts with, or -1
// when it starts with none or the sequence is cut off.
func SequenceLen(data []byte) int {
	if len(data) < 2 || data[0] != 0x1b {
		return -1
	}
	switch data[1] {
	case '[': // CSI: ends with @-~
		for i := 2; i < len(data); i++ {
			if data[i] >= 0x40 && data[i] <= 0x7e {
				return i + 1
			}
		}
	case ']': // OSC: BEL or ST
		for i := 2; i < len(data); i++ {
			if data[i] == 0x07 {
				return i + 1
			}
			if data[i] == 0x1b && i+1 < len(data) && data[i+1] == '\\' {
				return i + 2
			}
		}
	case 'P', 'X', '^', '_': // DCS/SOS/PM/APC: ST
		for i := 2; i < len(data); i++ {
			if data[i] == 0x1b && i+1 < len(data) && data[i+1] == '\\' {
				return i + 2
			}
		}
	default:
		// Any intermediate bytes (a charset choice, "ESC ( B"), then the final one.
		for i := 1; i < len(data); i++ {
			if data[i] < 0x20 || data[i] > 0x2f {
				return i + 1
			}
		}
	}
	return -1
}

// Plain is what a terminal would leave on screen of simple command output:
// no colours or other escape sequences, and only the last version of a line
// redrawn in place (a progress bar).
func Plain(in []byte) string {
	var b strings.Builder
	b.Grow(len(in))
	line := make([]byte, 0, 256)
	redraw := false
	for i := 0; i < len(in); i++ {
		c := in[i]
		switch {
		case c == 0x1b:
			n := SequenceLen(in[i:])
			if n < 0 {
				// Cut off by the end of what was kept.
				i = len(in)
				break
			}
			i += n - 1
		case c == '\n':
			b.Write(line)
			b.WriteByte('\n')
			line, redraw = line[:0], false
		case c == '\r':
			redraw = true
		case c == '\b':
			if len(line) > 0 {
				line = line[:len(line)-1]
			}
		case c == '\t' || c >= 0x20 && c != 0x7f:
			if redraw {
				line, redraw = line[:0], false
			}
			line = append(line, c)
		}
	}
	b.Write(line)
	return b.String()
}
