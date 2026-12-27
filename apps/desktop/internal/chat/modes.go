package chat

import "slices"

// Which permission modes a chat can be in. That depends on its agent (one may
// have no way to ask first) and on the model (one may not run in auto). The
// window has the same rules (frontend lib/permissionModes.ts).

// ModeOrder is every mode, in the order they are offered.
var ModeOrder = []string{ModeAsk, ModeAcceptEdits, ModeAuto, ModeFullAccess, ModePlan}

// ModeRank is how much leave a mode gives, least first.
func ModeRank(mode string) int {
	switch NormalizePermissionMode(mode) {
	case ModePlan:
		return 0
	case ModeAcceptEdits:
		return 2
	case ModeAuto:
		return 3
	case ModeFullAccess:
		return 4
	default:
		return 1
	}
}

// AgentModes is the modes an agent can be held to, whatever the model. An
// agent that doesn't say has them all.
func AgentModes(own []string) []string {
	if len(own) == 0 {
		return slices.Clone(ModeOrder)
	}
	return slices.DeleteFunc(slices.Clone(ModeOrder), func(mode string) bool { return !slices.Contains(own, mode) })
}

// ModeInForce is the mode to run in where the wanted one can't be had: the next
// one down, so it never gets more leave than it was given. Only an agent whose
// least is more than that runs above it, as that is what it does whatever it is
// told. own is the agent's modes, and model may be nil when it isn't known.
func ModeInForce(wanted string, own []string, model *ModelInfo) string {
	wanted = NormalizePermissionMode(wanted)
	available := AgentModes(own)
	if model != nil && model.NoAuto {
		available = slices.DeleteFunc(available, func(mode string) bool { return mode == ModeAuto })
	}
	if len(available) == 0 || slices.Contains(available, wanted) {
		return wanted
	}
	below, least := "", ""
	for _, mode := range available {
		// Not down to plan, which would stop the work rather than hold it back.
		if mode == ModePlan {
			continue
		}
		if ModeRank(mode) < ModeRank(wanted) && (below == "" || ModeRank(mode) > ModeRank(below)) {
			below = mode
		}
		if least == "" || ModeRank(mode) < ModeRank(least) {
			least = mode
		}
	}
	switch {
	case below != "":
		return below
	case least != "":
		return least
	}
	return available[0]
}
