package main

import (
	"fmt"

	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
)

// ChatSendResult says what became of a message the user sent.
type ChatSendResult struct {
	// Queued: the agent was busy, so it waits for the turn to end.
	Queued bool `json:"queued"`
	// Attachments the agent can't take, left out of the message.
	DroppedImages int `json:"droppedImages,omitempty"`
	DroppedPDFs   int `json:"droppedPdfs,omitempty"`
}

// acceptedAttachments keeps the attachments the session's agent takes and
// counts the rest, so the user is told rather than the agent dropping them
// unseen. An agent typed into a terminal takes none.
func (a *App) acceptedAttachments(sessionID string, images []chat.Image) ([]chat.Image, ChatSendResult) {
	var res ChatSendResult
	if len(images) == 0 {
		return nil, res
	}
	accepts := func(string) bool { return false }
	if a.adapterSupportsChat(sessionID) {
		if conn, err := a.ensureACP(sessionID); err == nil {
			accepts = func(mediaType string) bool { return core.AcceptsAttachment(conn, mediaType) }
		} else {
			// The send fails on its own and says why.
			accepts = func(string) bool { return true }
		}
	}
	kept := make([]chat.Image, 0, len(images))
	for _, img := range images {
		if img.Data == "" || img.MediaType == "" {
			continue
		}
		switch {
		case accepts(img.MediaType):
			kept = append(kept, img)
		case img.IsPDF():
			res.DroppedPDFs++
		default:
			res.DroppedImages++
		}
	}
	return kept, res
}

// ChatSendQueuedNow hands a queued message to the agent now, within the turn
// it is on.
func (a *App) ChatSendQueuedNow(sessionID, id string) error {
	if a.chat == nil {
		return fmt.Errorf("chat is not ready")
	}
	if err := a.guardChatUser(sessionID); err != nil {
		return err
	}
	_, err := a.chat.SendQueuedNow(sessionID, id)
	return shownInChat(err)
}

// ChatReorderQueue puts the queued messages in the order given.
func (a *App) ChatReorderQueue(sessionID string, ids []string) error {
	if a.chat == nil {
		return fmt.Errorf("chat is not ready")
	}
	if err := a.guardChatUser(sessionID); err != nil {
		return err
	}
	a.chat.ReorderQueue(sessionID, ids)
	return nil
}

// ChatGroupQueued has a queued message go with the one before it as one prompt,
// or takes one made of several apart again.
func (a *App) ChatGroupQueued(sessionID, id string, grouped bool) error {
	if a.chat == nil {
		return fmt.Errorf("chat is not ready")
	}
	if err := a.guardChatUser(sessionID); err != nil {
		return err
	}
	a.chat.GroupQueued(sessionID, id, grouped)
	return nil
}

// ChatRemoveQueued drops a queued message unsent.
func (a *App) ChatRemoveQueued(sessionID, id string) error {
	if a.chat == nil {
		return fmt.Errorf("chat is not ready")
	}
	if err := a.guardChatUser(sessionID); err != nil {
		return err
	}
	a.chat.RemoveQueued(sessionID, id)
	return nil
}

// ChatTakeQueued takes a queued message back into the composer to edit.
// Nil when it already went.
func (a *App) ChatTakeQueued(sessionID, id string) (*chat.TakenMessage, error) {
	if a.chat == nil {
		return nil, fmt.Errorf("chat is not ready")
	}
	if err := a.guardChatUser(sessionID); err != nil {
		return nil, err
	}
	taken, ok := a.chat.TakeQueued(sessionID, id)
	if !ok {
		return nil, nil
	}
	return &taken, nil
}

// ChatRetract stops the agent and, when it hadn't got anywhere with the
// user's last message, takes that message back so it can be reworded. Nil
// when there was nothing to take back.
func (a *App) ChatRetract(sessionID string) (*chat.TakenMessage, error) {
	if a.chat == nil {
		return nil, fmt.Errorf("chat is not ready")
	}
	if err := a.guardChatUser(sessionID); err != nil {
		return nil, err
	}
	last := a.chat.UnansweredUserID(sessionID)
	lastItem := a.chat.LastItemID(sessionID)
	a.chat.HoldQueue(sessionID)
	back, err := a.haltAgent(sessionID)
	if err != nil {
		return nil, err
	}
	// The last message was steered in and the agent never read it: the stop
	// queued it, but it was sent too soon, so it comes back to the box.
	if queueID, ok := back[lastItem]; ok {
		if taken, ok := a.chat.TakeQueued(sessionID, queueID); ok {
			return &taken, nil
		}
	}
	if last == "" {
		return nil, nil
	}
	taken, ok := a.chat.Retract(sessionID, last)
	if !ok {
		return nil, nil
	}
	return &taken, nil
}
