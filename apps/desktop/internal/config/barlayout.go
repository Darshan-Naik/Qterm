package config

import (
	"slices"
	"strings"
)

// Where a movable item of the title bar or the bottom bar sits.
const (
	BarTopLeft     = "top-left"
	BarTopRight    = "top-right"
	BarBottomLeft  = "bottom-left"
	BarBottomRight = "bottom-right"
)

var barAreas = []string{BarTopLeft, BarTopRight, BarBottomLeft, BarBottomRight}

const (
	maxBarItems     = 200
	maxBarItemIDLen = 200
)

// BarLayout is what the user changed about the title bar and the bottom bar,
// over where each item starts out. Ids of items that are gone for now stay, so
// one that returns goes back where it was.
type BarLayout struct {
	// Areas holds the items of each area the user arranged, in order.
	Areas map[string][]string `json:"areas,omitempty"`
	// Hidden items keep their place.
	Hidden []string `json:"hidden,omitempty"`
}

// NormalizeBarLayout keeps known areas and one place per item. Nil when
// nothing is left to remember.
func NormalizeBarLayout(in *BarLayout) *BarLayout {
	if in == nil {
		return nil
	}
	out := &BarLayout{Hidden: uniqueBarItems(in.Hidden, map[string]bool{})}
	placed := map[string]bool{}
	for _, area := range barAreas {
		ids, ok := in.Areas[area]
		if !ok {
			continue
		}
		if out.Areas == nil {
			out.Areas = map[string][]string{}
		}
		// An area emptied on purpose is a choice too.
		out.Areas[area] = append([]string{}, uniqueBarItems(ids, placed)...)
	}
	if len(out.Areas) == 0 && len(out.Hidden) == 0 {
		return nil
	}
	return out
}

func uniqueBarItems(ids []string, seen map[string]bool) []string {
	var out []string
	for _, id := range ids {
		id = strings.TrimSpace(id)
		if id == "" || len(id) > maxBarItemIDLen || seen[id] || len(out) == maxBarItems {
			continue
		}
		seen[id] = true
		out = append(out, id)
	}
	return slices.Clip(out)
}
