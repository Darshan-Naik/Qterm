package main

import (
	"testing"

	"qterm/internal/chat"
)

func TestChatSendQueuesWhileTheAgentWorks(t *testing.T) {
	a, prov := newChatTestApp(t, chatSession("c1"))
	if err := a.submitPrompt("c1", "first"); err != nil {
		t.Fatal(err)
	}
	img := []chat.Image{{MediaType: "image/png", Data: "eA=="}}
	res, err := a.ChatSend("c1", "second", img)
	if err != nil || !res.Queued || res.DroppedImages != 0 {
		t.Fatalf("busy agent: queued with its image: %+v %v", res, err)
	}
	if got := prov.conn("c1").messages(); len(got) != 1 {
		t.Fatalf("the queued message waits: %v", got)
	}
	a.chat.SetWorking("c1", false)
	waitFor(t, "the queued message to go", func() bool { return len(prov.conn("c1").messages()) == 2 })
}

func TestChatRetractStopsAndHandsTheMessageBack(t *testing.T) {
	a, prov := newChatTestApp(t, chatSession("c1"))
	if err := a.submitPrompt("c1", "too soon"); err != nil {
		t.Fatal(err)
	}
	taken, err := a.ChatRetract("c1")
	if err != nil || taken == nil || taken.Text != "too soon" {
		t.Fatalf("retract: %+v %v", taken, err)
	}
	if prov.conn("c1").interrupted != 1 {
		t.Fatal("the agent was stopped")
	}
	if n := a.chat.ItemCount("c1"); n != 0 {
		t.Fatalf("the message left the timeline: %d items", n)
	}
	if taken, _ := a.ChatRetract("c1"); taken != nil {
		t.Fatal("nothing left to take back")
	}
}
