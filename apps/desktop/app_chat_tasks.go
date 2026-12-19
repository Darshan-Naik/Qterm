package main

import (
	"fmt"
	"strings"

	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
)

// ChatReadTask is what a background task has done so far: a sub-agent's own
// timeline or the tail of a command's output. Kind "unavailable" when the
// session's agent can't say (yet).
func (a *App) ChatReadTask(sessionID, taskID, kind string) chat.TaskLog {
	unavailable := chat.TaskLog{Kind: "unavailable"}
	conn, ok := a.acpConn(strings.TrimSpace(sessionID))
	if !ok {
		return unavailable
	}
	tasks, ok := conn.(core.ChatTasks)
	if !ok {
		return unavailable
	}
	log, err := tasks.ReadTask(strings.TrimSpace(taskID), kind)
	if err != nil || log.Kind == "" {
		return unavailable
	}
	return log
}

// ChatStopTask stops one background task.
func (a *App) ChatStopTask(sessionID, taskID string) error {
	sessionID = strings.TrimSpace(sessionID)
	if err := a.guardChatUser(sessionID); err != nil {
		return err
	}
	conn, ok := a.acpConn(sessionID)
	if !ok {
		return fmt.Errorf("The agent isn’t running.")
	}
	tasks, ok := conn.(core.ChatTasks)
	if !ok {
		return fmt.Errorf("This agent can’t stop its tasks.")
	}
	return tasks.StopTask(strings.TrimSpace(taskID))
}
