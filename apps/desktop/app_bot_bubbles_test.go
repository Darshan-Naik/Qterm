//go:build !engine

package main

import (
	"testing"

	"qterm/internal/config"
)

func TestBotBubblesSwitchIsSavedAndBringsFacesBack(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	store, err := config.NewStore()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(store.Close)
	a := &App{store: store}
	if !a.botBubblesOn() {
		t.Fatal("bubbles should be on until turned off")
	}
	// The faces are off screen while the app is in front; the switch
	// must not read that as off.
	a.appInFront = true
	if on, err := a.ToggleBotBubbles(); err != nil || on {
		t.Fatalf("first toggle = %v, %v; want off", on, err)
	}
	if config.BotBubblesEnabled(store.Get()) {
		t.Fatal("off was not saved")
	}
	a.setBotPutAway("b1", true)
	if on, err := a.ToggleBotBubbles(); err != nil || !on {
		t.Fatalf("second toggle = %v, %v; want on", on, err)
	}
	if a.isBotPutAway("b1") {
		t.Fatal("turning bubbles on should bring back a put-away face")
	}
}
