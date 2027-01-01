//go:build !engine

package main

import (
	"slices"
	"testing"

	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
	"qterm/internal/notch"
	"qterm/internal/notify"
)

func labels(al *notch.Alert) []string {
	var out []string
	for _, act := range al.Actions {
		out = append(out, act.Label)
	}
	return out
}

func inNotch(a *App) []notch.Alert {
	s, _ := a.notch.Snapshot(1)
	return s.Pending
}

func TestTheNotchDrawsTheRequestAndOffersEveryAnswer(t *testing.T) {
	a, _, _ := newNotchTestApp(t)
	got := make(chan chat.ApprovalResponse, 1)
	go func() {
		resp, _ := a.askInChat("s1", chat.Approval{
			ID: "a1", ToolName: "Bash", Title: "Run: ls", CanAlwaysAllow: true,
			Input: map[string]any{"command": "ls\u200b", "BypassSandbox": true},
		}, make(chan struct{}))
		got <- resp
	}()
	waitFor(t, "the request in the notch", func() bool { return a.waitsOnApproval("s1") && len(inNotch(a)) == 1 })
	al := &inNotch(a)[0]
	if al.Request == nil || len(al.Request.Odd) != 1 || !slices.Equal(al.Request.Unknown, []string{"BypassSandbox"}) {
		t.Fatalf("%+v", al.Request)
	}
	if !slices.Equal(labels(al), []string{"Deny", "Always allow", "Allow"}) {
		t.Fatalf("%v", labels(al))
	}
	a.notch.Act(al.ID, al.Actions[1].ID)
	if resp := <-got; resp.Decision != "allow-always" {
		t.Fatalf("%+v", resp)
	}
}

func TestTwoRequestsAboutOneCallBothGetAnAnswer(t *testing.T) {
	a, _ := newChatTestApp(t, chatSession("c1"))
	host := &chatHostBridge{app: a, sessionID: "c1"}
	done := make(chan string, 2)
	for range 2 {
		go func() {
			resp, _ := host.RequestApproval(core.ChatApproval{ID: "p1", ItemID: "t1", Title: "Run"}, make(chan struct{}))
			done <- resp.Decision
		}()
	}
	waitFor(t, "both waiting", func() bool { return len(a.GetChatState("c1").Approvals) == 2 })
	a.chat.UpsertItem("c1", chat.Item{Kind: "tool", ID: "t1", Status: "running"})
	for _, req := range a.GetChatState("c1").Approvals {
		if err := a.ChatRespondApproval("c1", req.ID, chat.ApprovalResponse{Decision: "deny"}); err != nil {
			t.Fatal(err)
		}
		if got := <-done; got != "deny" {
			t.Fatal(got)
		}
	}
	if items := a.GetChatState("c1").Items; len(items) != 1 || !items[0].Declined {
		t.Fatalf("the call reads as declined: %+v", items)
	}
}

func TestASideChatsRequestIsAnnouncedAndAnsweredThere(t *testing.T) {
	a, _, _ := newNotchTestApp(t)
	host := &sideChatHostBridge{app: a, side: &sideChatSession{parentID: "s1"}}
	got := make(chan string, 1)
	go func() {
		resp, _ := host.RequestApproval(core.ChatApproval{ID: "a1", ToolName: "Bash", Title: "Run: ls"}, make(chan struct{}))
		got <- resp.Decision
	}()
	waitFor(t, "the side request", func() bool { return len(inNotch(a)) == 1 })
	al := inNotch(a)[0]
	a.notch.Act(al.ID, al.Actions[len(al.Actions)-1].ID)
	if d := <-got; d != "allow" {
		t.Fatal(d)
	}
	waitFor(t, "it to leave the notch", func() bool { return len(inNotch(a)) == 0 })
}

func TestSettingChangesGateBannerAllowAndNeverAlwaysAllow(t *testing.T) {
	short := chat.Approval{
		ID: "s1", ToolName: "update_settings", Title: "Change a setting", CanAlwaysAllow: false,
		Changes: []chat.ApprovalChange{{Name: "Theme", From: "Dark", To: "Light"}},
	}
	if got := bannerAnswers(&short); got != notify.AnswersYesNo {
		t.Fatalf("short change banner answers = %v, want %v", got, notify.AnswersYesNo)
	}
	if got := approvalActions(short, func(string) {}); len(got) != 2 || got[0].Label != "Deny" || got[1].Label != "Allow" {
		t.Fatalf("short change notch actions = %+v", got)
	}

	freeText := chat.Approval{
		ID: "s2", ToolName: "update_settings", Title: "Change a setting", CanAlwaysAllow: false,
		Changes: []chat.ApprovalChange{{Name: "Soul", From: "old", To: "new", Text: true}},
	}
	if got := bannerAnswers(&freeText); got != notify.AnswersInApp {
		t.Fatalf("free-text change banner answers = %v, want %v", got, notify.AnswersInApp)
	}
}
