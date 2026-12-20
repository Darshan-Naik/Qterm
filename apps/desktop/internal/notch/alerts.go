package notch

import (
	"strings"
	"time"
)

// Kind is how urgent an alert is, which sets its colour and how long it stays.
type Kind string

const (
	KindApproval Kind = "approval"
	KindInput    Kind = "input"
	KindDone     Kind = "done"
	KindInfo     Kind = "info"
	KindError    Kind = "error"
)

// Action tones: the primary action sits on the far right.
const (
	TonePrimary = "primary"
	ToneDanger  = "danger"
	ToneNeutral = "neutral"
)

// Duration is how long an alert stays before it shrinks back into the notch.
func Duration(k Kind) time.Duration {
	switch k {
	case KindApproval:
		return 14 * time.Second
	case KindInput:
		return 10 * time.Second
	case KindError:
		return 8 * time.Second
	default:
		return 6 * time.Second
	}
}

// InferKind reads an alert's urgency from its title and offered actions.
func InferKind(title string, actionLabels []string, hasReply bool) Kind {
	allow, deny := false, false
	for _, l := range actionLabels {
		switch strings.ToLower(strings.TrimSpace(l)) {
		case "allow":
			allow = true
		case "deny":
			deny = true
		}
	}
	if allow && deny {
		return KindApproval
	}
	lower := strings.ToLower(title)
	switch {
	case strings.Contains(lower, "approval"), strings.Contains(lower, "permission"):
		return KindApproval
	case hasReply, strings.Contains(lower, "needs input"), strings.Contains(lower, "needs your input"),
		strings.Contains(lower, "waiting"):
		return KindInput
	case strings.Contains(lower, "failed"), strings.Contains(lower, "error"):
		return KindError
	case strings.Contains(lower, "finished"), strings.Contains(lower, "done"),
		strings.Contains(lower, "replied"), strings.Contains(lower, "completed"):
		return KindDone
	default:
		return KindInfo
	}
}

// ActionTone colours a button by what it does.
func ActionTone(label string) string {
	switch strings.ToLower(strings.TrimSpace(label)) {
	case "allow", "approve", "accept":
		return TonePrimary
	case "deny", "reject", "decline":
		return ToneDanger
	default:
		return ToneNeutral
	}
}
