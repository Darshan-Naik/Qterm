// Package mdtext makes one-line previews of the markdown agents write: job
// reports, run summaries, notes and notifications.
package mdtext

import (
	"regexp"
	"strings"
	"unicode"
)

var (
	ruleLine     = regexp.MustCompile(`^[-*_=\s]{3,}$`)
	tableDivider = regexp.MustCompile(`^\|?[\s:|-]*-[\s:|-]*\|[\s:|-]*$`)
	htmlComment  = regexp.MustCompile(`^<!--.*-->$`)
	quotePrefix  = regexp.MustCompile(`^(?:>\s*)+`)
	headingStart = regexp.MustCompile(`^#{1,6}\s+`)
	headingEnd   = regexp.MustCompile(`\s+#+$`)
	bulletPrefix = regexp.MustCompile(`^[-*+]\s+(?:\[[ xX]\]\s+)?`)
	spaces       = regexp.MustCompile(`\s+`)

	linkOrImage = regexp.MustCompile(`!?\[([^\]\n]*)\]\([^)\n]*\)`)
	cutLink     = regexp.MustCompile(`!?\[([^\]\n]+)\]\([^)\n]*$`)
	autoLink    = regexp.MustCompile(`<(https?://[^>\s]+)>`)
	inlineTag   = regexp.MustCompile(`(?i)</?(?:b|strong|i|em|code|span|a|p|del|s|u|mark|small|sub|sup)(?:\s[^>]*)?>`)
	breakTag    = regexp.MustCompile(`(?i)<br\s*/?>`)
	starred     = regexp.MustCompile(`\*{1,3}([^*\s](?:[^*]*[^*\s])?)\*{1,3}`)
	struck      = regexp.MustCompile(`~~([^~]+)~~`)
	escaped     = regexp.MustCompile("\\\\([\\\\`*_{}\\[\\]()#+\\-.!~|>])")
	codeSpan    = regexp.MustCompile("(`+)(.+?)(`+)")
)

// FirstLine is the first line that says something, without its block marks (a
// heading's #, a bullet, a quote). Its inline formatting stays.
func FirstLine(text string) string {
	lines := strings.Split(strings.ReplaceAll(text, "\r\n", "\n"), "\n")
	fence := false
	for _, raw := range lines[frontMatterEnd(lines):] {
		line := strings.TrimSpace(raw)
		if strings.HasPrefix(line, "```") || strings.HasPrefix(line, "~~~") {
			fence = !fence
			continue
		}
		if line == "" || (!fence && isStructure(line)) {
			continue
		}
		if line = bareLine(line); Plain(line) != "" {
			return line
		}
	}
	return ""
}

// Plain is a line of inline markdown as text, also one that was cut short.
func Plain(line string) string {
	var out strings.Builder
	rest := line
	for rest != "" {
		m := codeSpan.FindStringSubmatchIndex(rest)
		if m == nil || m[3]-m[2] != m[7]-m[6] {
			break
		}
		// What is in code is as it reads: no emphasis or links in there.
		out.WriteString(plainProse(rest[:m[0]]))
		out.WriteString(strings.TrimSpace(rest[m[4]:m[5]]))
		rest = rest[m[1]:]
	}
	out.WriteString(plainProse(rest))
	return strings.TrimSpace(spaces.ReplaceAllString(out.String(), " "))
}

// Preview is the first line of text, plain, at most max characters.
func Preview(text string, max int) string {
	return clip(Plain(FirstLine(text)), max)
}

// Summary is the first line of text with its inline formatting, or its plain
// text cut to max characters when it reads longer than that: a cut through
// the formatting would leave half a link behind.
func Summary(text string, max int) string {
	line := FirstLine(text)
	plain := Plain(line)
	if len([]rune(plain)) <= max {
		return line
	}
	return clip(plain, max)
}

func clip(text string, max int) string {
	runes := []rune(text)
	if max <= 0 || len(runes) <= max {
		return text
	}
	return strings.TrimRight(string(runes[:max-1]), " ") + "…"
}

func isStructure(line string) bool {
	return ruleLine.MatchString(line) || tableDivider.MatchString(line) || htmlComment.MatchString(line)
}

// frontMatterEnd is the line after a leading `--- … ---` block.
func frontMatterEnd(lines []string) int {
	if len(lines) == 0 || strings.TrimSpace(lines[0]) != "---" {
		return 0
	}
	for i := 1; i < len(lines) && i < 32; i++ {
		if t := strings.TrimSpace(lines[i]); t == "---" || t == "..." {
			return i + 1
		}
	}
	return 0
}

func bareLine(line string) string {
	line = quotePrefix.ReplaceAllString(line, "")
	if headingStart.MatchString(line) {
		line = headingEnd.ReplaceAllString(headingStart.ReplaceAllString(line, ""), "")
	}
	line = bulletPrefix.ReplaceAllString(line, "")
	if len(line) > 2 && strings.HasPrefix(line, "|") && strings.HasSuffix(line, "|") {
		var cells []string
		for _, cell := range strings.Split(strings.Trim(line, "|"), "|") {
			if cell = strings.TrimSpace(cell); cell != "" {
				cells = append(cells, cell)
			}
		}
		line = strings.Join(cells, " · ")
	}
	return strings.TrimSpace(spaces.ReplaceAllString(line, " "))
}

// Escaped characters sit out the replacements in a private-use range, so an
// escaped star isn't taken for emphasis.
const escapeBase = 0xE000

func hideEscapes(s string) string {
	return escaped.ReplaceAllStringFunc(s, func(m string) string { return string(escapeBase + rune(m[1])) })
}

func showEscapes(s string) string {
	return strings.Map(func(r rune) rune {
		if r >= escapeBase && r < escapeBase+128 {
			return r - escapeBase
		}
		return r
	}, s)
}

func plainProse(s string) string {
	s = hideEscapes(s)
	s = linkOrImage.ReplaceAllString(s, "$1")
	s = cutLink.ReplaceAllString(s, "$1")
	s = autoLink.ReplaceAllString(s, "$1")
	s = breakTag.ReplaceAllString(s, " ")
	s = inlineTag.ReplaceAllString(s, "")
	s = starred.ReplaceAllString(s, "$1")
	s = struck.ReplaceAllString(s, "$1")
	// Left open by a cut.
	s = strings.ReplaceAll(s, "**", "")
	return showEscapes(stripUnderscores(s))
}

// stripUnderscores drops _emphasis_ at word edges only: a name such as
// user_id keeps its underscores.
func stripUnderscores(s string) string {
	runes := []rune(s)
	word := func(i int) bool {
		return i >= 0 && i < len(runes) && (unicode.IsLetter(runes[i]) || unicode.IsDigit(runes[i]))
	}
	open := -1
	drop := map[int]bool{}
	for i, r := range runes {
		if r != '_' {
			continue
		}
		switch {
		case !word(i-1) && word(i+1):
			open = i
		case open >= 0 && word(i-1) && !word(i+1):
			drop[open], drop[i] = true, true
			open = -1
		}
	}
	if len(drop) == 0 {
		return s
	}
	out := make([]rune, 0, len(runes))
	for i, r := range runes {
		if !drop[i] {
			out = append(out, r)
		}
	}
	return string(out)
}
