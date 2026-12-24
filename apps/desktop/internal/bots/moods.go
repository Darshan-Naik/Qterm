package bots

import "time"

// Moods are the faces a bot can put on for a while (bot_express), in the
// order they are offered. What each looks like is the UI's.
var Moods = []string{
	"happy",
	"excited",
	"celebrating",
	"proud",
	"grateful",
	"playful",
	"surprised",
	"curious",
	"confused",
	"focused",
	"creative",
	"cool",
	"relaxed",
	"worried",
	"sorry",
	"sad",
	"sleepy",
}

// NeutralMood takes a mood off again.
const NeutralMood = "neutral"

// ExpressTool is the tool a bot changes its face with. The face is what the
// user sees of it, so the chat doesn't list the call as a step.
const ExpressTool = "bot_express"

const (
	// MoodDefault is how long a mood lasts when the bot doesn't say.
	MoodDefault = 30 * time.Second
	// MoodMax is the longest one lasts: a mood is a moment, not a setting.
	MoodMax = 10 * time.Minute
)

// ValidMood reports whether mood is a face a bot can put on.
func ValidMood(mood string) bool {
	for _, m := range Moods {
		if m == mood {
			return true
		}
	}
	return false
}

// MoodDuration keeps a requested length within what a mood may last. Zero or
// less asks for the default.
func MoodDuration(seconds float64) time.Duration {
	if seconds <= 0 {
		return MoodDefault
	}
	d := time.Duration(seconds * float64(time.Second))
	return min(max(d, time.Second), MoodMax)
}
