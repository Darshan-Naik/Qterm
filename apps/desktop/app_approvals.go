package main

import (
	"errors"
	"fmt"
	"os"
	"strings"

	"qterm/internal/activity"
	"qterm/internal/chat"
	"qterm/internal/notch"
	"qterm/internal/notify"
)

// What agents stop to ask the user: a permission, a plan, a question, a form.
// Each waits here until one place answers it (its chat, the notch, a bot's
// popover, a banner), and then it is gone from all of them.

var errApprovalGone = errors.New("That approval is gone.")

// sideApproval marks a side chat's request where only its id is carried.
const sideApproval = "side:"

// ChatRespondApproval answers a pending approval in full: an edited plan,
// a tool server form's values, or a note sent back with a deny. A session the
// user may only read is no exception: its agent is stopped on them, and
// nobody else can answer.
func (a *App) ChatRespondApproval(sessionID, approvalID string, resp chat.ApprovalResponse) error {
	sessionID = strings.TrimSpace(sessionID)
	approvalID = strings.TrimSpace(approvalID)
	if sessionID == "" || approvalID == "" {
		return fmt.Errorf("Need a session and an approval id.")
	}
	return a.answerApproval(approvalPrefix(sessionID)+approvalID, resp)
}

func approvalPrefix(sessionID string) string { return sessionID + "\x00" }

func (a *App) answerApproval(key string, resp chat.ApprovalResponse) error {
	a.approvalMu.Lock()
	ch := a.approvals[key]
	delete(a.approvals, key)
	a.approvalMu.Unlock()
	if ch == nil {
		return errApprovalGone
	}
	select {
	case ch <- resp:
		return nil
	default:
		return errApprovalGone
	}
}

// answerFromAfar is an answer given on a banner or in the notch.
func (a *App) answerFromAfar(sessionID, approvalID, decision string) {
	resp := chat.ApprovalResponse{Decision: decision}
	if id, side := strings.CutPrefix(approvalID, sideApproval); side {
		_ = a.answerApproval(sideApprovalPrefix(sessionID)+id, resp)
		return
	}
	_ = a.answerApproval(approvalPrefix(sessionID)+approvalID, resp)
}

// asShown is a request with all that has to be pointed out about it, and what
// its paths are told from.
func (a *App) asShown(sessionID string, req chat.Approval) chat.Approval {
	req = req.Inspected()
	if meta, ok := a.sessionMeta(sessionID); ok {
		req.Folder = a.chatCwd(meta)
	}
	req.Home, _ = os.UserHomeDir()
	return req
}

// waitForAnswer puts a request up and waits. settled is given the answer, or
// nil when there was none: the session closed, or abort.
func (a *App) waitForAnswer(
	prefix string, req chat.Approval, abort <-chan struct{},
	added func(chat.Approval), settled func(chat.Approval, *chat.ApprovalResponse),
) (chat.ApprovalResponse, error) {
	if req.ID = strings.TrimSpace(req.ID); req.ID == "" {
		req.ID = "approval"
	}
	ch := make(chan chat.ApprovalResponse, 1)
	a.approvalMu.Lock()
	if a.approvals == nil {
		a.approvals = map[string]chan chat.ApprovalResponse{}
	}
	// A second request about the same call waits beside the first.
	for base, n := req.ID, 2; a.approvals[prefix+req.ID] != nil; n++ {
		req.ID = fmt.Sprintf("%s#%d", base, n)
	}
	a.approvals[prefix+req.ID] = ch
	a.approvalMu.Unlock()

	added(req)
	select {
	case <-abort:
		a.approvalMu.Lock()
		if a.approvals[prefix+req.ID] == ch {
			delete(a.approvals, prefix+req.ID)
		}
		a.approvalMu.Unlock()
	case resp, ok := <-ch:
		if ok {
			settled(req, &resp)
			return resp, nil
		}
	}
	settled(req, nil)
	return chat.ApprovalResponse{}, fmt.Errorf("cancelled")
}

// askInChat puts something to the user in a session's chat and waits for the
// answer: what its agent asks, or a step the app wants their word on whatever
// the agent runs under. An error is no answer: the session closed, or abort.
func (a *App) askInChat(sessionID string, req chat.Approval, abort <-chan struct{}) (chat.ApprovalResponse, error) {
	return a.waitForAnswer(approvalPrefix(sessionID), a.asShown(sessionID, req), abort,
		func(req chat.Approval) { a.approvalAdded(sessionID, req) },
		func(req chat.Approval, resp *chat.ApprovalResponse) {
			if resp != nil && resp.Decision == "deny" && a.chat != nil {
				a.chat.Decline(sessionID, req.ItemID)
			}
			a.approvalSettled(sessionID, req.ID, resp != nil)
		})
}

// longestWaiting is the request to put in front of the user: they are answered
// in the order they came.
func (a *App) longestWaiting(sessionID string, req chat.Approval) chat.Approval {
	if a.chat != nil {
		if waiting := a.chat.Approvals(sessionID); len(waiting) > 0 {
			return waiting[0]
		}
	}
	return req
}

// approvalAdded records a pending approval and asks for the user's attention.
func (a *App) approvalAdded(sessionID string, req chat.Approval) {
	if a.chat != nil {
		a.chat.AddApproval(sessionID, req)
	}
	a.emit("chat:approval", map[string]any{"sessionId": sessionID, "approval": req})
	first := a.longestWaiting(sessionID, req)
	a.noteBlockedOn(sessionID, first)
	a.noteBotApproval(sessionID, first.Title)
	a.announceApproval(sessionID, first)
	a.wakeBotBubbleForSession(sessionID)
}

// noteBlockedOn has the session read as stopped on an approval.
func (a *App) noteBlockedOn(sessionID string, req chat.Approval) {
	a.activity.Apply(sessionID, activity.Event{Kind: activity.Blocked, Notice: titleOr(req.Title, "Needs your approval")})
}

// announceApproval tells the user an agent is stopped on an approval.
func (a *App) announceApproval(sessionID string, req chat.Approval) {
	a.notifyNews(sessionNews{
		kind: notify.KindNeedsInput, sessionID: sessionID, suffix: "needs your approval",
		body: titleOr(req.Banner(), "The agent needs your approval."), approval: &req,
	})
}

// approvalSettled drops an answered or aborted approval; the attention mark
// goes when nothing is left pending.
func (a *App) approvalSettled(sessionID, approvalID string, answered bool) {
	if a.chat != nil {
		a.chat.RemoveApproval(sessionID, approvalID)
		if rest := a.chat.Approvals(sessionID); len(rest) > 0 {
			// What was shown may be the one just answered: show the next.
			a.clearApprovalBanner(sessionID)
			a.noteBlockedOn(sessionID, rest[0])
			a.noteBotApproval(sessionID, rest[0].Title)
			a.announceApproval(sessionID, rest[0])
			return
		}
	}
	a.activity.Apply(sessionID, activity.Event{Kind: activity.Answered})
	a.clearApprovalBanner(sessionID)
	a.clearBotChatNote(sessionID, "needs-you")
}

func sideApprovalTag(parentID string) string { return "side-approval-" + parentID }

// announceSideApproval tells the user a side chat is stopped on them. The
// session it is beside carries on, so only this says so.
func (a *App) announceSideApproval(parentID string, req chat.Approval) {
	req.ID = sideApproval + req.ID
	a.notifyNews(sessionNews{
		kind: notify.KindNeedsInput, sessionID: parentID, tag: sideApprovalTag(parentID),
		suffix: "side chat needs your approval",
		body:   titleOr(req.Banner(), "The agent needs your approval."), approval: &req,
	})
}

func (a *App) sideApprovalSettled(parentID string) {
	a.withdraw(sideApprovalTag(parentID))
	a.forgetNeedsBanner(sideApprovalTag(parentID))
}

// approvalActions are the answers to a request that can be given anywhere,
// the likely one last. What isn't a yes or a no is answered in the chat.
func approvalActions(req chat.Approval, answer func(decision string)) []notch.NoticeAction {
	actions := []notch.NoticeAction{
		{Label: "Deny", Tone: notch.ToneDanger, Run: func() { answer("deny") }},
	}
	if !req.YesOrNo() {
		return append(actions, notch.NoticeAction{Label: "Open", Tone: notch.TonePrimary, Opens: true})
	}
	if req.CanAlwaysAllow {
		actions = append(actions, notch.NoticeAction{
			Label: "Always allow", Tone: notch.ToneNeutral, Run: func() { answer("allow-always") },
		})
	}
	return append(actions, notch.NoticeAction{Label: "Allow", Tone: notch.TonePrimary, Run: func() { answer("allow") }})
}

// bannerAnswers is which of them a macOS notification offers.
func bannerAnswers(req *chat.Approval) notify.Answers {
	switch {
	case req == nil:
		return notify.AnswersNone
	case !req.YesOrNo() || !req.BannerShowsAllChanges():
		return notify.AnswersInApp
	case req.CanAlwaysAllow:
		return notify.AnswersAlways
	default:
		return notify.AnswersYesNo
	}
}
