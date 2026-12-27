package claude

import (
	"qterm/internal/chat"
)

// fastSpeed is its one faster speed, as the app lists it.
const fastSpeed = "fast"

var fastOffReasons = map[string]string{
	"free":                 "it needs a paid plan",
	"preference":           "your organization has it turned off",
	"extra_usage_disabled": "extra usage is off for this account",
	"model_not_allowed":    "this model isn’t allowed it",
	"not_first_party":      "this sign-in doesn’t have it",
}

func speedsOf(model jsonObj) []chat.ModelSpeed {
	if !isTrue(model["supportsFastMode"]) {
		return nil
	}
	return []chat.ModelSpeed{{ID: fastSpeed, Label: "Fast"}}
}

// whyNotFast is why a turn with Fast on ran at standard speed, "" when it didn't.
func whyNotFast(result jsonObj) string {
	state, why := str(result["fast_mode_state"]), str(result["fast_mode_disabled_reason"])
	switch {
	case state == "cooldown":
		return "Fast is paused after a rate limit. Answering at standard speed."
	case state != "off" || why == "" || why == "pending":
		return ""
	}
	if reason := fastOffReasons[why]; reason != "" {
		return "Fast isn’t available: " + reason + ". Answering at standard speed."
	}
	return "Fast isn’t available. Answering at standard speed."
}

func (c *connection) boostsOn() chat.Boosts {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.boosts
}

// SetBoosts implements core.ChatBooster.
func (c *connection) SetBoosts(boosts chat.Boosts) error {
	c.mu.Lock()
	c.boosts = boosts
	c.mu.Unlock()
	_, err := c.request("apply_flag_settings", map[string]any{"settings": map[string]any{
		"fastMode": boosts.Speed == fastSpeed, "ultracode": boosts.Ultracode,
	}}, controlTimeout)
	return err
}
