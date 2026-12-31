package control

import (
	"fmt"
	"math"
	"slices"
	"strconv"
	"strings"
)

// SettingKind is what a setting takes.
type SettingKind int

const (
	SettingSwitch SettingKind = iota
	SettingChoice
	SettingNumber
	SettingText
)

// Setting is one of the app's settings, for an agent the user asked to change
// one. Most are how the app looks and behaves, and are simply changed. The rest
// decide what an agent may do, what is spent or what gets installed: an agent
// must not be able to give itself those, so the user says yes each time.
type Setting struct {
	Key string
	// Name is what the Settings page calls it, which is how the user is asked.
	Name string
	// About is one line for the agent.
	About string
	Kind  SettingKind
	// Choices are the values a choice takes.
	Choices []string
	// Labels are what the Settings page calls values, where that isn't the value.
	Labels map[string]string
	// Min and Max bound a number.
	Min, Max float64
	// Asks: the user is asked before it changes.
	Asks bool
	Read func() any
	// Refuse is why a value of the right kind can\'t be had now; nil for none.
	Refuse func(any) string
	// Write takes a value Problem had nothing against.
	Write func(any) error
}

// takes is Kind in the form an agent reads.
func (s Setting) takes() any {
	switch s.Kind {
	case SettingChoice:
		return s.Choices
	case SettingNumber:
		return map[string]any{"min": s.Min, "max": s.Max}
	case SettingText:
		return "text"
	}
	return "boolean"
}

// View is the setting as read_settings lists it.
func (s Setting) View() map[string]any {
	view := map[string]any{"key": s.Key, "about": s.About, "value": s.Read(), "takes": s.takes()}
	if s.Asks {
		view["asksUser"] = true
	}
	return view
}

// Problem is why a value won't do; "" when it will.
func (s Setting) Problem(value any) string {
	switch s.Kind {
	case SettingChoice:
		if v, ok := value.(string); !ok || !slices.Contains(s.Choices, v) {
			return fmt.Sprintf("%q is one of: %s.", s.Key, strings.Join(s.Choices, ", "))
		}
	case SettingNumber:
		if v, ok := value.(float64); !ok || v < s.Min || v > s.Max || v != math.Trunc(v) {
			return fmt.Sprintf("%q is a whole number from %s to %s.", s.Key, number(s.Min), number(s.Max))
		}
	case SettingText:
		if _, ok := value.(string); !ok {
			return fmt.Sprintf("%q is text.", s.Key)
		}
	default:
		if _, ok := value.(bool); !ok {
			return fmt.Sprintf("%q is true or false.", s.Key)
		}
	}
	if s.Refuse != nil {
		return s.Refuse(value)
	}
	return ""
}

func number(v float64) string { return strconv.FormatFloat(v, 'f', -1, 64) }

// InWords is a value as the user sees it in Settings.
func (s Setting) InWords(value any) string {
	switch v := value.(type) {
	case bool:
		if v {
			return "On"
		}
		return "Off"
	case string:
		if label, ok := s.Labels[v]; ok {
			return label
		}
		return v
	case float64:
		return number(v)
	}
	return fmt.Sprint(value)
}

// SettingChange is a setting and the value it is to have.
type SettingChange struct {
	Setting  Setting
	From, To any
}

// PlanChanges checks what an agent wants changed, all of it before any of it is.
func PlanChanges(settings []Setting, wanted map[string]any) ([]SettingChange, error) {
	if len(wanted) == 0 {
		return nil, Fail(`"changes" has to name at least one setting.`)
	}
	out := make([]SettingChange, 0, len(wanted))
	// In the order they are listed, which is how the user is asked.
	for _, setting := range settings {
		value, ok := wanted[setting.Key]
		if !ok {
			continue
		}
		if problem := setting.Problem(value); problem != "" {
			return nil, Fail(problem)
		}
		out = append(out, SettingChange{Setting: setting, From: setting.Read(), To: value})
	}
	if len(out) < len(wanted) {
		for key := range wanted {
			if !slices.ContainsFunc(out, func(c SettingChange) bool { return c.Setting.Key == key }) {
				return nil, Fail(fmt.Sprintf("No setting %q. Use read_settings to see what there is.", key))
			}
		}
	}
	return out, nil
}

// Asked is the changes the user has to agree to: those that change something.
func Asked(changes []SettingChange) []SettingChange {
	var out []SettingChange
	for _, c := range changes {
		if c.Setting.Asks && c.From != c.To {
			out = append(out, c)
		}
	}
	return out
}
