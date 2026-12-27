package chat

import "slices"

// effortOrder is the effort levels as the agents name them, least first. Each
// model takes some of these, so one picked for one model may not exist on the
// next. The window has the same rule (frontend lib/effort.ts).
var effortOrder = []string{"off", "none", "minimal", "low", "medium", "high", "xhigh", "max", "ultra"}

func effortRank(level string) int {
	if at := slices.Index(effortOrder, level); at >= 0 {
		return at
	}
	// An agent's own name for a level says nothing of where it stands.
	return slices.Index(effortOrder, "medium")
}

// NearestEffort is the level to carry on at with another model: the same one,
// or the nearest it has. Of two as near it is the lower, so it never costs more
// than was asked for. "" only for a model with no levels.
func NearestEffort(wanted string, levels []string) string {
	if slices.Contains(levels, wanted) {
		return wanted
	}
	// One that says where it stands, before one that doesn't ("default").
	named := slices.DeleteFunc(slices.Clone(levels), func(level string) bool { return !slices.Contains(effortOrder, level) })
	if len(named) == 0 {
		named = levels
	}
	target, best, bestGap := effortRank(wanted), "", 0
	for _, level := range named {
		gap := effortRank(level) - target
		if gap < 0 {
			gap = -gap
		}
		if best == "" || gap < bestGap || (gap == bestGap && effortRank(level) < effortRank(best)) {
			best, bestGap = level, gap
		}
	}
	return best
}
