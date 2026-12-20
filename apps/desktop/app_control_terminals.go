package main

import (
	"fmt"

	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/sessionlaunch"
)

const (
	terminalOutputDefault = 4000
	terminalOutputMax     = 100_000
	ctrlC                 = "\x03"
)

// scopedTerminal resolves a terminal or session the caller named (shell or
// agent), rejecting only the caller's own pane so interrupting or closing it
// does not stop the caller mid-turn.
func (h *controlHost) scopedTerminal(caller string, args map[string]any) (config.SessionMeta, error) {
	id := argString(args, "terminalId")
	if id == "" {
		id = argString(args, "id")
	}
	if id == "" {
		return config.SessionMeta{}, control.Fail("Need a terminal id.")
	}
	meta, ok := h.app.sessionMeta(id)
	if !ok || meta.Archived {
		return config.SessionMeta{}, control.Fail(fmt.Sprintf("No terminal %q. Use list_terminals to see what there is.", id))
	}
	if id == caller {
		return config.SessionMeta{}, control.Fail("That is your own terminal.")
	}
	return meta, nil
}

func (h *controlHost) terminalRunning(id string) bool {
	if h.app.pty == nil {
		return false
	}
	_, ok := h.app.pty.Get(id)
	return ok
}

func (h *controlHost) ReadTerminalOutput(caller string, args map[string]any) (any, error) {
	id := argString(args, "terminalId")
	if id == "" {
		id = argString(args, "id")
	}
	// Reading is fine for the caller's own terminal too.
	if id != caller {
		if _, err := h.scopedTerminal(caller, args); err != nil {
			return nil, err
		}
	}
	limit := terminalOutputDefault
	if n, ok := argFloat(args, "maxChars"); ok && n > 0 {
		limit = min(max(int(n), 200), terminalOutputMax)
	}
	text, _ := h.app.sessionOutputTail(id, limit+1)
	truncated := len([]rune(text)) > limit
	if truncated {
		runes := []rune(text)
		text = string(runes[len(runes)-limit:])
	}
	return map[string]any{
		"terminalId": id,
		"output":     text,
		"truncated":  truncated,
		"running":    h.terminalRunning(id),
	}, nil
}

func (h *controlHost) InterruptTerminal(caller string, args map[string]any) (any, error) {
	meta, err := h.scopedTerminal(caller, args)
	if err != nil {
		return nil, err
	}
	if meta.Kind == sessionlaunch.KindAgent || meta.AgentCLI != "" {
		if err := h.app.interruptAgent(meta.ID); err != nil {
			return nil, control.Fail(err.Error())
		}
		return map[string]any{"ok": true, "terminalId": meta.ID}, nil
	}
	if !h.terminalRunning(meta.ID) {
		return nil, control.Fail(fmt.Sprintf("Terminal %q is not running.", meta.Name))
	}
	if err := h.app.WriteSessionInternal(meta.ID, ctrlC); err != nil {
		return nil, control.Fail(err.Error())
	}
	return map[string]any{"ok": true, "terminalId": meta.ID}, nil
}

func (h *controlHost) CloseTerminal(caller string, args map[string]any) (any, error) {
	meta, err := h.scopedTerminal(caller, args)
	if err != nil {
		return nil, err
	}
	_ = h.app.killSessionUnchecked(meta.ID)
	return map[string]any{"ok": true, "closed": meta.ID}, nil
}
