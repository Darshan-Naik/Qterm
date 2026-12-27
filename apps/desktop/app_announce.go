package main

import (
	"qterm/internal/chat"
	"qterm/internal/notch"
	"qterm/internal/notify"
)

// The user is told of something in one place only: the notch when this Mac has
// one, it is on and they are in another app, and a macOS notification
// otherwise. A reply is offered only in the notch.

// announcement is news for the user, wherever it ends up being shown.
type announcement struct {
	// tag replaces an earlier announcement with the same one.
	tag   string
	kind  notch.Kind
	title string
	body  string
	// sessionID is who it is about: a session, or an orchestrator by its tab.
	sessionID string
	// from is who it is from when that is not the app: an extension.
	from string
	// approvalID can be allowed or denied on the spot.
	approvalID string
	// reply: the agent can be answered in words.
	reply bool
	// silent: shown without a sound.
	silent bool
}

func (a *App) announce(n announcement) {
	if a.notch != nil && a.notch.Show(a.noticeFor(n)) {
		if a.poster != nil {
			// An older banner about the same thing is out of date now.
			a.poster.Remove(n.tag)
		}
		return
	}
	if a.poster != nil && !a.appIsFront() {
		a.poster.Post(notify.Note{
			ID: n.tag, Title: n.title, From: n.from, Body: n.body, SessionID: n.sessionID, ApprovalID: n.approvalID, Silent: n.silent,
		})
	}
}

// withdraw takes an announcement down wherever it was shown.
func (a *App) withdraw(tag string) {
	if a.poster != nil {
		a.poster.Remove(tag)
	}
	if a.notch != nil {
		a.notch.Withdraw(tag)
	}
}

// noticeFor is an announcement as the notch takes it.
func (a *App) noticeFor(n announcement) notch.Notice {
	out := notch.Notice{
		Tag: n.tag, Kind: n.kind, Title: n.title, Body: n.body, SessionID: n.sessionID,
		Open: func() { a.focusSessionInApp(n.sessionID) },
	}
	if n.sessionID == "" {
		// Where a session's notice names its project.
		out.Project = n.from
		return out
	}
	row := a.trayRowForSession(n.sessionID)
	if t, ok := a.orchestratorByTab(n.sessionID); ok {
		row = a.orchestratorRow(t)
	}
	out.Name, out.Project, out.Color = row.Name, row.Project, row.Color
	if n.approvalID != "" {
		out.Actions = approvalActions(func(decision string) {
			_ = a.ChatRespondApproval(n.sessionID, n.approvalID, chat.ApprovalResponse{Decision: decision})
		})
	}
	if n.reply {
		out.Send, out.Reply = a.replyTo(n.sessionID)
	}
	return out
}

// approvalActions are the answers to a plain permission, the likely one last.
func approvalActions(answer func(decision string)) []notch.NoticeAction {
	return []notch.NoticeAction{
		{Label: "Deny", Tone: notch.ToneDanger, Run: func() { answer("deny") }},
		{Label: "Allow", Tone: notch.TonePrimary, Run: func() { answer("allow") }},
	}
}

// replyTo is how the user answers a session from outside the app. Nil when it
// has no agent, or isn't theirs to write to.
func (a *App) replyTo(sessionID string) (func(text string) error, notch.ReplyBox) {
	meta, ok := a.sessionMeta(sessionID)
	if !ok {
		return nil, notch.ReplyBox{}
	}
	adapter := sessionAdapterID(meta.AdapterID, meta.AgentCLI)
	if adapter == "" || adapter == "plain" {
		return nil, notch.ReplyBox{}
	}
	guard, send := a.guardUserInput, a.SendPromptToSession
	if a.isChatView(sessionID) {
		guard = a.guardChatUser
		send = func(id, text string) error {
			_, err := a.sendUserMessage(id, text, nil, false)
			return err
		}
	}
	if guard(sessionID) != nil {
		return nil, notch.ReplyBox{}
	}
	files := checkoutID(meta.ProjectID, a.sessionWorktree(meta.ProjectID, meta.Cwd))
	return func(text string) error {
		if err := send(sessionID, text); err != nil {
			return err
		}
		// Not everything the notch shows of it: news that came since stays.
		a.activity.Typed(sessionID)
		a.removeSessionBanners(sessionID)
		return nil
	}, notch.ReplyBox{ProjectID: files, AdapterID: adapter, Folder: meta.Cwd}
}
