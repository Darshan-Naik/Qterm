//go:build !engine

package main

import (
	"testing"

	"qterm/internal/config"

	"github.com/wailsapp/wails/v3/pkg/application"
)

func testScreen(id string, x, w, h int, primary bool) *application.Screen {
	return &application.Screen{
		ID: id, X: x, IsPrimary: primary, Size: application.Size{Width: w, Height: h},
		Bounds:   application.Rect{X: x, Width: w, Height: h},
		WorkArea: application.Rect{X: x, Y: 25, Width: w, Height: h - 25},
	}
}

func TestBubbleStaysInReachAsDisplaysChange(t *testing.T) {
	laptop, monitor := testScreen("1", 0, 1500, 900, true), testScreen("2", 1500, 2500, 1400, false)
	both, alone := []*application.Screen{monitor, laptop}, []*application.Screen{laptop}
	at := func(b config.BotMeta, screens []*application.Screen) [2]int {
		x, y := placeBubble(b, 0, screens)
		return [2]int{x, y}
	}

	var bot config.BotMeta
	home := at(bot, alone)
	if home != [2]int{1500 - botBubbleSize - botScreenEdge, 25 + 875*4/10 - botBubbleSize/2} {
		t.Fatalf("never moved: %v", home)
	}
	rememberBubble(&bot, 200, 300, both)
	rememberBubble(&bot, 3000, 1000, both)
	if got := at(bot, both); got != [2]int{3000, 1000} {
		t.Fatalf("where it was put: %v", got)
	}
	if got := at(bot, alone); got != [2]int{200, 300} {
		t.Fatalf("its display is gone, so where it was on this one: %v", got)
	}
	if got := at(bot, both); got != [2]int{3000, 1000} {
		t.Fatalf("and back with it: %v", got)
	}
	small := testScreen("2", 1500, 1000, 700, false)
	if got := at(bot, []*application.Screen{laptop, small}); got != [2]int{2500 - botBubbleSize, 700 - botBubbleSize} {
		t.Fatalf("a smaller screen: %v", got)
	}

	// Saved before places were kept per display.
	x, y := 3000, 1000
	old := config.BotMeta{BubbleX: &x, BubbleY: &y}
	if got := at(old, both); got != [2]int{3000, 1000} {
		t.Fatalf("old place: %v", got)
	}
	if got := at(old, alone); got != home {
		t.Fatalf("old place off every screen: %v", got)
	}
}
