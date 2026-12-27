package appext

import (
	"fmt"
	"slices"
	"strings"
)

// What an extension asks of the app's main window. Where a call has been
// reshaped, the names it took before are still read.

const maxInsertChars = 50_000

func (h *Host) askUI(id, action string, params map[string]any) (any, error) {
	if h.cb == nil {
		return nil, hostFail("The app is not ready.")
	}
	if err := h.cb.UIRequest(id, action, params); err != nil {
		return nil, err
	}
	return map[string]any{"ok": true}, nil
}

// askUser is askUI for something the user answers: it returns once they do.
func (h *Host) askUser(id, action string, params map[string]any) (any, error) {
	if h.cb == nil {
		return nil, hostFail("The app is not ready.")
	}
	h.asksMu.Lock()
	h.asks[id]++
	h.asksMu.Unlock()
	defer func() {
		h.asksMu.Lock()
		if h.asks[id]--; h.asks[id] <= 0 {
			delete(h.asks, id)
		}
		h.asksMu.Unlock()
	}()
	return h.cb.UIAsk(id, action, params)
}

// asking reports whether the extension has a question up for the user.
func (h *Host) asking(id string) bool {
	h.asksMu.Lock()
	defer h.asksMu.Unlock()
	return h.asks[id] > 0
}

// questionOf reads a confirm's or prompt's words: a title and a line under
// it. A question asked with only a message has it as the title. Whose
// question it is comes last, so an extension can't pass for the app.
func (h *Host) questionOf(id string, params hostParams) (map[string]any, error) {
	title := params.optStr("title", 120)
	about := params.optStr("description", 600)
	if message := params.optStr("message", 600); message != "" {
		if title == "" {
			title = message
		} else if about == "" {
			about = message
		}
	}
	if title == "" {
		return nil, hostFail("%q must be a non-empty string.", "title")
	}
	confirm := params.optStr("confirmLabel", 30)
	if confirm == "" {
		confirm = params.optStr("ok", 30)
	}
	return map[string]any{
		"title":        title,
		"description":  about,
		"asker":        fmt.Sprintf("Asked by the “%s” extension.", h.nameOf(id)),
		"confirmLabel": confirm,
		"cancelLabel":  params.optStr("cancel", 30),
	}, nil
}

// menuItems checks a menu's entries. A separator has nothing else to it.
func menuItems(v any) ([]any, error) {
	arr, _ := v.([]any)
	if len(arr) > 60 {
		arr = arr[:60]
	}
	out := make([]any, 0, len(arr))
	picks := false
	for _, raw := range arr {
		entry, ok := raw.(map[string]any)
		if !ok {
			continue
		}
		if entry["separator"] == true {
			out = append(out, map[string]any{"separator": true})
			continue
		}
		p := hostParams(entry)
		itemID, err := p.str("id", 64)
		if err != nil {
			return nil, err
		}
		label, err := p.str("label", 80)
		if err != nil {
			return nil, err
		}
		picks = true
		out = append(out, map[string]any{
			"id": itemID, "label": label,
			"icon": p.optStr("icon", 60), "detail": p.optStr("detail", 80),
			"destructive": entry["destructive"] == true,
			"disabled":    entry["disabled"] == true,
			"checked":     entry["checked"] == true,
		})
	}
	if !picks {
		return nil, hostFail("%q needs at least one entry with an id and a label.", "items")
	}
	return out, nil
}

// labelSegments reads up to four short counts, each with a tone of its own.
func labelSegments(v any) []any {
	arr, _ := v.([]any)
	var out []any
	for i, raw := range arr {
		if i == 4 {
			break
		}
		obj, ok := raw.(map[string]any)
		if !ok {
			continue
		}
		seg := map[string]any{}
		if t, ok := obj["text"].(string); ok {
			seg["text"] = cut(t, 8)
		}
		if t, ok := obj["tone"].(string); ok {
			seg["tone"] = cut(t, 20)
		}
		out = append(out, seg)
	}
	return out
}

// contributes checks that the extension declares what a call names.
func (h *Host) contributes(id, kind, name string, declared func(Contributes) bool) error {
	ext := h.registry.Active(id)
	if ext == nil {
		return hostFail("This extension is switched off.")
	}
	if !declared(ext.Manifest.Contributes) {
		return hostFail("The extension has no %s %q.", kind, name)
	}
	return nil
}

func (h *Host) uiMethods() map[string]hostMethod {
	return map[string]hostMethod{
		// Text beside one of its bar items' icons; segments makes several,
		// each behind a dot of its own tone.
		"ui.setLabel": {run: func(id string, params hostParams) (any, error) {
			item, err := params.str("item", 64)
			if err != nil {
				return nil, err
			}
			text, _ := params.raw("text", 32)
			return h.askUI(id, "setLabel", map[string]any{
				"item": item, "text": text, "tone": params.optStr("tone", 20),
				"segments": labelSegments(params["segments"]),
			})
		}},
		"ui.setBadge": {run: func(id string, params hostParams) (any, error) {
			item, err := params.str("item", 64)
			if err != nil {
				return nil, err
			}
			return h.askUI(id, "setBadge", map[string]any{
				"item": item, "text": params["text"], "badge": params["badge"], "count": params["count"],
			})
		}},
		// Shows or hides one of its bar items or sidebar views.
		"ui.setVisible": {run: func(id string, params hostParams) (any, error) {
			item, err := params.str("item", 64)
			if err != nil {
				return nil, err
			}
			return h.askUI(id, "setVisible", map[string]any{"item": item, "visible": params["visible"] != false})
		}},
		"ui.closePopover": {run: func(id string, params hostParams) (any, error) {
			item, err := params.str("item", 64)
			if err != nil {
				return nil, err
			}
			return h.askUI(id, "closePopover", map[string]any{"item": item})
		}},
		"ui.revealSession": {needs: "workspace:read", run: func(_ string, params hostParams) (any, error) {
			sessionID, err := params.str("sessionId", 64)
			if err != nil {
				return nil, err
			}
			if h.cb == nil {
				return nil, hostFail("The app is not ready.")
			}
			if err := h.cb.RevealSession(sessionID); err != nil {
				return nil, err
			}
			return map[string]any{"ok": true}, nil
		}},
		"ui.toast": {run: func(id string, params hostParams) (any, error) {
			message, err := params.str("message", 300)
			if err != nil {
				return nil, err
			}
			if h.cb == nil {
				return nil, hostFail("The app is not ready.")
			}
			if err := h.cb.NotifyToast(id, message, params.optStr("description", 600), params.optStr("tone", 20)); err != nil {
				return nil, err
			}
			return map[string]any{"ok": true}, nil
		}},
		"ui.openWindow": {run: func(id string, params hostParams) (any, error) {
			windowID, err := params.str("window", 64)
			if err != nil {
				return nil, err
			}
			if err := h.contributes(id, "window", windowID, func(c Contributes) bool {
				return slices.ContainsFunc(c.Windows, func(w Window) bool { return w.ID == windowID })
			}); err != nil {
				return nil, err
			}
			if h.cb == nil {
				return nil, hostFail("The app is not ready.")
			}
			if err := h.cb.OpenExtensionWindow(id, windowID, params.object("params")); err != nil {
				return nil, err
			}
			return map[string]any{"ok": true}, nil
		}},
		"ui.closeWindow": {run: func(id string, params hostParams) (any, error) {
			windowID, err := params.str("window", 64)
			if err != nil {
				return nil, err
			}
			if h.cb == nil {
				return nil, hostFail("The app is not ready.")
			}
			if err := h.cb.CloseExtensionWindow(id, windowID); err != nil {
				return nil, err
			}
			return map[string]any{"ok": true}, nil
		}},
		"ui.openPanel": {run: func(id string, params hostParams) (any, error) {
			panel, err := params.str("panel", 64)
			if err != nil {
				return nil, err
			}
			if err := h.contributes(id, "panel", panel, func(c Contributes) bool {
				return slices.ContainsFunc(c.Panels, func(p Panel) bool { return p.ID == panel })
			}); err != nil {
				return nil, err
			}
			out := map[string]any{"panel": panel, "title": params.optStr("title", 80)}
			// Left out, a panel already open keeps the ones it has.
			if given, ok := params["params"].(map[string]any); ok {
				out["params"] = given
			}
			return h.askUI(id, "openPanel", out)
		}},
		// One of its dialogs, over the app. Resolves what its page closed it
		// with (ui.closeDialog), or null when it was dismissed.
		"ui.openDialog": {run: func(id string, params hostParams) (any, error) {
			dialog, err := params.str("dialog", 64)
			if err != nil {
				return nil, err
			}
			if err := h.contributes(id, "dialog", dialog, func(c Contributes) bool {
				return slices.ContainsFunc(c.Dialogs, func(d Dialog) bool { return d.ID == dialog })
			}); err != nil {
				return nil, err
			}
			return h.askUser(id, "openDialog", map[string]any{
				"dialog": dialog, "title": params.optStr("title", 80), "params": params.object("params"),
			})
		}},
		"ui.closeDialog": {run: func(id string, params hostParams) (any, error) {
			return h.askUI(id, "closeDialog", map[string]any{
				"dialog": params.optStr("dialog", 64), "result": params["result"],
			})
		}},
		"ui.setTheme": {run: func(id string, params hostParams) (any, error) {
			theme, err := params.str("theme", 64)
			if err != nil {
				return nil, err
			}
			return h.askUI(id, "setTheme", map[string]any{"theme": theme})
		}},
		"ui.showSidebar": {run: func(id string, params hostParams) (any, error) {
			view, err := params.str("view", 64)
			if err != nil {
				return nil, err
			}
			return h.askUI(id, "showSidebar", map[string]any{"view": view})
		}},
		// Opens or closes one of the app's sidebars; without open, the other
		// way. With view it shows or hides one of its own views instead.
		"ui.setSidebar": {run: func(id string, params hostParams) (any, error) {
			if view := params.optStr("view", 64); view != "" {
				return h.askUI(id, "setSidebar", map[string]any{"view": view, "visible": params["visible"] != false})
			}
			side := "right"
			if params["side"] == "left" {
				side = "left"
			}
			out := map[string]any{"side": side}
			if open, ok := params["open"].(bool); ok {
				out["open"] = open
			}
			return h.askUI(id, "setSidebar", out)
		}},
		// Into the conversation named, or the one in front.
		"ui.insertInComposer": {run: func(id string, params hostParams) (any, error) {
			text, _ := params.raw("text", maxInsertChars)
			if text == "" {
				return nil, hostFail("%q must be a non-empty string.", "text")
			}
			return h.askUI(id, "insertInComposer", map[string]any{
				"text": text, "sessionId": params.optStr("sessionId", 64),
			})
		}},
		"ui.openSettings": {run: func(id string, params hostParams) (any, error) {
			page := params.optStr("section", 64)
			if page == "" {
				page = params.optStr("page", 64)
			}
			return h.askUI(id, "openSettings", map[string]any{"page": page})
		}},
		"ui.openFile": {run: func(id string, params hostParams) (any, error) {
			path, err := params.str("path", 1000)
			if err != nil {
				return nil, err
			}
			out := map[string]any{"path": path, "projectId": params.optStr("projectId", 64)}
			if line, ok := asInt(params["line"]); ok && line > 0 {
				out["line"] = line
			}
			return h.askUI(id, "openFile", out)
		}},
		"ui.revealTerminal": {run: func(id string, params hostParams) (any, error) {
			terminal, err := terminalParam(params)
			if err != nil {
				return nil, err
			}
			return h.askUI(id, "revealTerminal", map[string]any{"sessionId": terminal})
		}},
		"ui.confirm": {run: func(id string, params hostParams) (any, error) {
			question, err := h.questionOf(id, params)
			if err != nil {
				return nil, err
			}
			question["destructive"] = params["destructive"] == true
			answer, err := h.askUser(id, "confirm", question)
			return answer == true, err
		}},
		// Resolves the text, or null when it was dismissed.
		"ui.prompt": {run: func(id string, params hostParams) (any, error) {
			question, err := h.questionOf(id, params)
			if err != nil {
				return nil, err
			}
			question["placeholder"] = params.optStr("placeholder", 200)
			question["value"], _ = params.raw("value", 4000)
			answer, err := h.askUser(id, "prompt", question)
			if text, ok := answer.(string); ok {
				return text, err
			}
			return nil, err
		}},
		// By one of its bar items (item), at a point (x and y, which a page
		// gives in its own coordinates), else in the middle of the window.
		// Resolves the id picked, or null.
		"ui.showMenu": {run: func(id string, params hostParams) (any, error) {
			items, err := menuItems(params["items"])
			if err != nil {
				return nil, err
			}
			out := map[string]any{
				"items": items, "item": params.optStr("item", 64),
				"title": strings.TrimSpace(params.optStr("title", 80)),
			}
			x, okX := params["x"].(float64)
			y, okY := params["y"].(float64)
			if okX && okY {
				out["x"], out["y"] = x, y
			}
			answer, err := h.askUser(id, "showMenu", out)
			if picked, ok := answer.(string); ok {
				return picked, err
			}
			return nil, err
		}},
	}
}
