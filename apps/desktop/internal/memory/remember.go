package memory

import (
	"fmt"
	"regexp"
	"slices"
	"strings"
	"time"
)

var datedNote = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}:\s*`)

// Remember adds a dated line to a bot's memory. replaces is a piece of each line
// the new one takes the place of: learning is also letting go, and two rules that
// disagree are worse than none. The error is for the bot, and nothing is changed.
func Remember(memory, note string, replaces []string, now time.Time) (string, error) {
	lines := strings.Split(strings.TrimSpace(memory), "\n")
	for _, piece := range replaces {
		if piece = strings.TrimSpace(piece); piece == "" {
			continue
		}
		var found []int
		for i, line := range lines {
			if strings.Contains(line, piece) {
				found = append(found, i)
			}
		}
		if len(found) != 1 {
			how := "Nothing"
			if len(found) > 1 {
				how = "More than one line"
			}
			return "", fmt.Errorf("%s in your memory has %q. Quote a piece of exactly one line. Nothing was changed.", how, piece)
		}
		lines = slices.Delete(lines, found[0], found[0]+1)
	}
	// Dated here, so a date of its own at the front is one too many.
	note = datedNote.ReplaceAllString(strings.Join(strings.Fields(note), " "), "")
	lines = append(lines, "- "+now.Format("2006-01-02")+": "+note)
	return strings.TrimSpace(strings.Join(lines, "\n")), nil
}
