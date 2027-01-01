//go:build !engine

package main

import (
	"strings"
	"testing"
)

func TestBotPickerOrderPutsWaitingBotsFirst(t *testing.T) {
	bots := []BotOverlaySnapshot{{ID: "a"}, {ID: "b", NeedsYou: true}, {ID: "c"}, {ID: "d", NeedsYou: true}}
	botPickerOrder(bots)
	got := []string{}
	for _, b := range bots {
		got = append(got, b.ID)
	}
	if strings.Join(got, "") != "bdac" {
		t.Fatalf("got %v", got)
	}
}

func TestBotsHotkeyStep(t *testing.T) {
	one, two := []string{"a"}, []string{"a", "b"}
	for _, c := range []struct {
		name     string
		ids      []string
		listUp   bool
		chatUp   string
		wantList bool
		wantChat string
	}{
		{"no bots: the list offers one", nil, false, "", true, ""},
		{"no bots, list up: closes", nil, true, "", false, ""},
		{"one bot: its chat", one, false, "", false, "a"},
		{"one bot, its chat up: closes", one, false, "a", false, ""},
		{"several: the list", two, false, "", true, ""},
		{"several, a chat up: back to the list", two, false, "b", true, ""},
		{"several, list up: closes", two, true, "", false, ""},
	} {
		if list, chat := botsHotkeyStep(c.ids, c.listUp, c.chatUp); list != c.wantList || chat != c.wantChat {
			t.Errorf("%s: got list=%v chat=%q", c.name, list, chat)
		}
	}
}
