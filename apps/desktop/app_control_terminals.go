package main

import (
	"fmt"
	"strings"

	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/sessionlaunch"
)

const (
	terminalOutputDefault = 4000
	terminalOutputMax     = 100_000
	ctrlC                 = "\x03"

	// Opening a terminal needs no approval, so this is what stands between a
	// confused loop and a wall of shells.
	maxAgentTerminals = 16
)

// runsAgent reports whether a session has an agent in it rather than a shell.
func runsAgent(meta config.SessionMeta) bool {
	return meta.Kind == sessionlaunch.KindAgent || meta.AgentCLI != ""
}

func terminalArg(args map[string]any) string {
	if id := argString(args, "terminalId"); id != "" {
		return id
	}
	return argString(args, "id")
}

// scopedTerminal resolves a pane the caller named, whether a shell or an agent
// runs in it. Not the caller's own: interrupting or closing that would stop the
// caller itself.
func (h *controlHost) scopedTerminal(caller string, args map[string]any) (config.SessionMeta, error) {
	id := terminalArg(args)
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

// terminalState is what runs in a terminal now and how the last command in it
// ended, as far as its shell reports that.
func (h *controlHost) terminalState(id string, into map[string]any) map[string]any {
	_, alive := h.app.pty.Get(id)
	into["running"] = alive
	if h.app.shells == nil {
		return into
	}
	if alive {
		into["commandRunning"] = h.app.shells.Running(id)
	}
	if last, ok := h.app.shells.Last(id); ok && last.ExitCode >= 0 {
		into["lastExitCode"] = last.ExitCode
	}
	return into
}

func (h *controlHost) terminalView(meta config.SessionMeta) map[string]any {
	projectID := normProjectID(meta.ProjectID)
	view := map[string]any{
		"id": meta.ID, "name": meta.Name, "projectId": projectID, "cwd": meta.Cwd,
	}
	if runsAgent(meta) {
		view["agent"] = sessionAdapterID(meta.AdapterID, meta.AgentCLI)
	}
	if p, ok := h.projectMeta(projectID); ok {
		view["projectName"] = p.Name
	}
	if meta.CreatedBy == createdByAgent {
		view["createdBy"] = meta.CreatedBy
	}
	return h.terminalState(meta.ID, view)
}

func (h *controlHost) terminals(keep func(config.SessionMeta) bool) []config.SessionMeta {
	var out []config.SessionMeta
	for _, meta := range h.app.store.Get().Sessions {
		if !meta.Archived && keep(meta) {
			out = append(out, meta)
		}
	}
	return out
}

func (h *controlHost) ListTerminals(_ string, args map[string]any) (any, error) {
	only := argString(args, "projectId")
	if err := h.knownProject(only); err != nil {
		return nil, err
	}
	found := h.terminals(func(m config.SessionMeta) bool {
		return only == "" || normProjectID(m.ProjectID) == normProjectID(only)
	})
	out := make([]map[string]any, 0, len(found))
	for _, meta := range found {
		out = append(out, h.terminalView(meta))
	}
	return out, nil
}

func (h *controlHost) CreateTerminal(caller string, args map[string]any) (any, error) {
	live := h.terminals(func(m config.SessionMeta) bool {
		_, alive := h.app.pty.Get(m.ID)
		return alive && m.CreatedBy == createdByAgent && !runsAgent(m)
	})
	if len(live) >= maxAgentTerminals {
		return nil, control.Fail(fmt.Sprintf("%d terminals opened by agents are already running, which is the limit. Close some with close_terminal before opening more.", len(live)))
	}
	me, _ := h.app.sessionMeta(caller)
	place, err := h.spawnPlace(me, map[string]any{"projectId": args["projectId"], "cwd": args["cwd"]})
	if err != nil {
		return nil, err
	}
	command := argString(args, "command")
	name := argString(args, "name")
	if name == "" {
		name = command
	}
	dto, err := h.app.createShellSession(place.projectID, name, place.cwd, createdByAgent, false)
	if err != nil {
		return nil, control.Fail("The terminal could not be opened. " + err.Error())
	}
	if command != "" {
		// Typed ahead: the shell runs it once it is up.
		if err := h.app.WriteSessionInternal(dto.ID, command+"\r"); err != nil {
			return nil, control.Fail(err.Error())
		}
	}
	meta, _ := h.app.sessionMeta(dto.ID)
	return h.terminalView(meta), nil
}

// WriteTerminal types into a pane, the caller's own when none is named. A chat
// has no prompt to type at, so what is written to one is a message.
func (h *controlHost) WriteTerminal(caller string, args map[string]any) (any, error) {
	id := terminalArg(args)
	if id == "" {
		id = caller
	}
	data := rawString(args, "data", "text", "input")
	submit := argBool(args, "submit", false)
	if data == "" && !submit {
		return nil, control.Fail("Need text to type.")
	}
	if id != caller {
		meta, err := h.scopedTerminal(caller, map[string]any{"terminalId": id})
		if err != nil {
			return nil, err
		}
		if h.app.isChatView(id) {
			if err := h.SendPrompt(caller, id, data); err != nil {
				return nil, err
			}
			return map[string]any{"ok": true, "terminalId": id}, nil
		}
		if _, alive := h.app.pty.Get(id); !alive {
			return nil, control.Fail(fmt.Sprintf("Terminal %q is not running. Open a new one with create_terminal.", meta.Name))
		}
	}
	if submit && !strings.HasSuffix(data, "\r") && !strings.HasSuffix(data, "\n") {
		data += "\r"
	}
	if err := h.app.WriteSessionInternal(id, data); err != nil {
		return nil, control.Fail(err.Error())
	}
	return map[string]any{"ok": true, "terminalId": id}, nil
}

// rawString is the first of keys that was given, spaces and all.
func rawString(args map[string]any, keys ...string) string {
	for _, key := range keys {
		if v, ok := args[key].(string); ok && v != "" {
			return v
		}
	}
	return ""
}

func (h *controlHost) ReadTerminalOutput(caller string, args map[string]any) (any, error) {
	id := terminalArg(args)
	// Reading is fine for the caller's own terminal too.
	if id != caller {
		if _, err := h.scopedTerminal(caller, args); err != nil {
			return nil, err
		}
	}
	if h.app.isChatView(id) {
		return h.ReadSessionOutput(caller, map[string]any{"sessionId": id, "maxChars": args["maxChars"]})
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
	return h.terminalState(id, map[string]any{
		"terminalId": id, "output": text, "truncated": truncated,
	}), nil
}

func (h *controlHost) InterruptTerminal(caller string, args map[string]any) (any, error) {
	meta, err := h.scopedTerminal(caller, args)
	if err != nil {
		return nil, err
	}
	if runsAgent(meta) {
		if err := h.app.interruptAgent(meta.ID); err != nil {
			return nil, control.Fail(err.Error())
		}
		return map[string]any{"ok": true, "terminalId": meta.ID}, nil
	}
	if _, alive := h.app.pty.Get(meta.ID); !alive {
		return nil, control.Fail(fmt.Sprintf("Terminal %q is not running.", meta.Name))
	}
	if err := h.app.WriteSessionInternal(meta.ID, ctrlC); err != nil {
		return nil, control.Fail(err.Error())
	}
	return map[string]any{"ok": true, "terminalId": meta.ID}, nil
}

// RenameTerminal names a terminal, by default the caller's own pane.
func (h *controlHost) RenameTerminal(caller string, args map[string]any) (any, error) {
	id := terminalArg(args)
	if id == "" {
		id = caller
	}
	if err := h.RenameSession(caller, id, argString(args, "name")); err != nil {
		return nil, err
	}
	return map[string]any{"ok": true, "terminalId": id}, nil
}

func (h *controlHost) CloseTerminal(caller string, args map[string]any) (any, error) {
	meta, err := h.scopedTerminal(caller, args)
	if err != nil {
		return nil, err
	}
	if err := h.CloseSession(caller, meta.ID); err != nil {
		return nil, err
	}
	return map[string]any{"ok": true, "closed": meta.ID}, nil
}
