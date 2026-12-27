package main

import (
	"fmt"
	"strings"
	"time"

	"qterm/internal/browser"
	"qterm/internal/config"
	"qterm/internal/control"
)

// Agent tools for the built-in browser. They reach every tab in the app, and
// none of them raises a window or takes focus: the user sees the tabs in their
// panel when they look.

func init() {
	for _, d := range browser.Devices {
		control.BrowserDeviceIDs = append(control.BrowserDeviceIDs, fmt.Sprintf("%s (%dx%d)", d.ID, d.Width, d.Height))
	}
}

const agentLoadTimeout = 15 * time.Second

func (h *controlHost) browser() (*browser.Manager, error) {
	if h.app.browser == nil {
		return nil, control.Fail("The built-in browser is not ready.")
	}
	return h.app.browser, nil
}

// scopedTab resolves any open browser tab the agent named.
func (h *controlHost) scopedTab(caller string, args map[string]any) (*browser.Manager, string, error) {
	m, err := h.browser()
	if err != nil {
		return nil, "", err
	}
	tabID := strings.TrimSpace(asString(args["tabId"]))
	if tabID == "" {
		return nil, "", control.Fail("Need a tabId. Use browser_list_tabs to see the open ones.")
	}
	if _, ok := m.Get(tabID); !ok {
		return nil, "", control.Fail(fmt.Sprintf("No browser tab %q. Use browser_list_tabs to see the open ones.", tabID))
	}
	h.showAgent(caller, m, tabID)
	return m, tabID, nil
}

// showAgent shows the user the agent is in the tab, in its project's colour.
func (h *controlHost) showAgent(caller string, m *browser.Manager, tabID string) {
	by := browser.Visitor{Agent: caller}
	if h.app.store != nil {
		by.Still = config.NormalizeMotionLevel(h.app.store.Get().MotionLevel) != config.MotionFull
	}
	if h.app.projects != nil {
		if owner, ok := m.ProjectOf(tabID); ok {
			if p, ok := h.app.projects.Get(owner); ok {
				by.Color = p.Color
			}
		}
	}
	m.AgentUsing(tabID, by)
}

func agentTabView(t browser.Tab) map[string]any {
	out := map[string]any{
		"tabId": t.ID, "url": t.URL, "title": t.Title, "projectId": t.ProjectID, "inApp": t.InApp,
	}
	if t.Loading {
		out["loading"] = true
	}
	if t.Error != "" {
		out["error"] = t.Error
	}
	if t.Device != nil {
		out["device"] = t.Device.ID
	}
	return out
}

func failAgent(err error) error {
	if err == nil {
		return nil
	}
	if _, ok := err.(*control.Error); ok {
		return err
	}
	return control.Fail(err.Error())
}

func (h *controlHost) BrowserOpen(caller string, args map[string]any) (any, error) {
	m, err := h.browser()
	if err != nil {
		return nil, err
	}
	projectID := strings.TrimSpace(asString(args["projectId"]))
	if projectID == "" {
		projectID = h.callerProjectID(caller)
	}
	url := strings.TrimSpace(asString(args["url"]))
	if url == "" {
		return nil, control.Fail(`"url" is required.`)
	}
	tab, err := h.app.BrowserOpen(projectID, url, false)
	if err != nil {
		return nil, failAgent(err)
	}
	if tab.InApp {
		h.showAgent(caller, m, tab.ID)
		// Beside the chat the user is reading, so they see what it does there.
		if caller != "" && h.app.focusedSession() == caller {
			h.app.emit("browser:agent-opened", map[string]any{"projectId": projectID, "tabId": tab.ID})
		}
		tab, _ = m.WaitLoad(tab.ID, agentLoadTimeout)
	}
	return agentTabView(tab), nil
}

func (h *controlHost) BrowserListTabs(_ string, args map[string]any) (any, error) {
	m, err := h.browser()
	if err != nil {
		return nil, err
	}
	projectID := strings.TrimSpace(asString(args["projectId"]))
	tabs := m.List(nil)
	out := make([]map[string]any, 0, len(tabs))
	for _, t := range tabs {
		if projectID == "" || browser.SameProject(t.ProjectID, projectID) {
			out = append(out, agentTabView(t))
		}
	}
	return out, nil
}

func (h *controlHost) BrowserNavigate(caller string, args map[string]any) (any, error) {
	m, tabID, err := h.scopedTab(caller, args)
	if err != nil {
		return nil, err
	}
	before, _ := m.Get(tabID)
	url := strings.TrimSpace(asString(args["url"]))
	action := strings.TrimSpace(asString(args["action"]))
	switch {
	case url != "":
		if _, err := h.app.BrowserNavigate(tabID, url); err != nil {
			return nil, failAgent(err)
		}
	case action == "back" || action == "forward" || action == "reload":
		cmd, _ := browser.ParseNavCommand(action)
		if _, err := m.Command(tabID, cmd); err != nil {
			return nil, failAgent(err)
		}
	default:
		return nil, control.Fail(`Give either "url" or "action" (back, forward, reload).`)
	}
	after, _ := m.WaitLoad(tabID, agentLoadTimeout)
	out := agentTabView(after)
	if after.URL == before.URL {
		delete(out, "url")
	}
	if after.Title == before.Title {
		delete(out, "title")
	}
	out["tabId"] = tabID
	return out, nil
}

func (h *controlHost) BrowserClose(caller string, args map[string]any) (any, error) {
	_, tabID, err := h.scopedTab(caller, args)
	if err != nil {
		return nil, err
	}
	if err := h.app.BrowserClose(tabID); err != nil {
		return nil, failAgent(err)
	}
	return map[string]any{"ok": true}, nil
}

func (h *controlHost) BrowserSnapshot(caller string, args map[string]any) (any, error) {
	m, tabID, err := h.scopedTab(caller, args)
	if err != nil {
		return nil, err
	}
	out, err := m.Snapshot(tabID, browser.SnapshotOptions{
		MaxNodes:        anyInt(args["maxNodes"], 0),
		MaxText:         anyInt(args["maxText"], 0),
		InteractiveOnly: asBool(args["interactiveOnly"]),
		Selector:        strings.TrimSpace(asString(args["selector"])),
	})
	if err != nil {
		return nil, failAgent(err)
	}
	return out, nil
}

func (h *controlHost) BrowserAct(caller string, args map[string]any) (any, error) {
	m, tabID, err := h.scopedTab(caller, args)
	if err != nil {
		return nil, err
	}
	out, err := m.Act(tabID, browser.ActRequest{
		Kind:     asString(args["kind"]),
		Ref:      asString(args["ref"]),
		Selector: asString(args["selector"]),
		Text:     asString(args["text"]),
		Key:      asString(args["key"]),
		DeltaX:   anyFloat(args["deltaX"]),
		DeltaY:   anyFloat(args["deltaY"]),
		Clear:    asBool(args["clear"]),
		Submit:   asBool(args["submit"]),
	})
	if err != nil {
		return nil, failAgent(err)
	}
	return out, nil
}

func (h *controlHost) BrowserAnnotate(caller string, args map[string]any) (any, error) {
	m, tabID, err := h.scopedTab(caller, args)
	if err != nil {
		return nil, err
	}
	out, err := m.Annotate(tabID, browser.AnnotateRequest{
		Ref:      asString(args["ref"]),
		Selector: asString(args["selector"]),
		Label:    asString(args["label"]),
		Color:    asString(args["color"]),
		Clear:    asBool(args["clear"]),
	})
	if err != nil {
		return nil, failAgent(err)
	}
	return out, nil
}

func (h *controlHost) BrowserReadPage(caller string, args map[string]any) (any, error) {
	m, tabID, err := h.scopedTab(caller, args)
	if err != nil {
		return nil, err
	}
	text, err := m.ReadText(tabID, asString(args["selector"]))
	if err != nil {
		return nil, failAgent(err)
	}
	return map[string]any{"text": text}, nil
}

func (h *controlHost) BrowserScreenshot(caller string, args map[string]any) (any, error) {
	m, tabID, err := h.scopedTab(caller, args)
	if err != nil {
		return nil, err
	}
	path, err := m.Screenshot(tabID, browser.ScreenshotOptions{
		Ref:      asString(args["ref"]),
		Selector: asString(args["selector"]),
		FullPage: asBool(args["fullPage"]),
	})
	if err != nil {
		return nil, failAgent(err)
	}
	return map[string]any{"path": path}, nil
}

func (h *controlHost) BrowserConsole(caller string, args map[string]any) (any, error) {
	m, tabID, err := h.scopedTab(caller, args)
	if err != nil {
		return nil, err
	}
	entries, err := m.Console(tabID, asBool(args["clear"]))
	if err != nil {
		return nil, failAgent(err)
	}
	out := make([]map[string]any, 0, len(entries))
	for _, e := range entries {
		row := map[string]any{
			"level": e.Level,
			"text":  e.Text,
			"at":    time.UnixMilli(e.At).UTC().Format(time.RFC3339),
		}
		if e.Source != "" {
			row["source"] = e.Source
		}
		out = append(out, row)
	}
	return out, nil
}

func (h *controlHost) BrowserNetwork(caller string, args map[string]any) (any, error) {
	m, tabID, err := h.scopedTab(caller, args)
	if err != nil {
		return nil, err
	}
	if id := strings.TrimSpace(asString(args["requestId"])); id != "" {
		detail, err := m.NetworkDetail(tabID, id)
		if err != nil {
			return nil, failAgent(err)
		}
		return detail, nil
	}
	entries, err := m.Network(tabID, browser.NetworkQuery{
		FailedOnly:  asBool(args["failedOnly"]),
		URLContains: asString(args["urlContains"]),
		Limit:       80,
		Clear:       asBool(args["clear"]),
	})
	if err != nil {
		return nil, failAgent(err)
	}
	return map[string]any{"requests": entries}, nil
}

func (h *controlHost) BrowserSetDevice(caller string, args map[string]any) (any, error) {
	m, tabID, err := h.scopedTab(caller, args)
	if err != nil {
		return nil, err
	}
	device, err := h.app.BrowserSetDevice(tabID, asString(args["device"]))
	if err != nil {
		return nil, failAgent(err)
	}
	m.WaitLoad(tabID, agentLoadTimeout)
	if device == nil {
		return map[string]any{"device": "desktop"}, nil
	}
	return map[string]any{"device": device.ID, "width": device.Width, "height": device.Height}, nil
}

func (h *controlHost) BrowserWait(caller string, args map[string]any) (any, error) {
	m, tabID, err := h.scopedTab(caller, args)
	if err != nil {
		return nil, err
	}
	timeout := time.Duration(anyInt(args["timeoutMs"], 0)) * time.Millisecond
	out, err := m.Wait(tabID, browser.WaitQuery{
		Text:     asString(args["text"]),
		Selector: asString(args["selector"]),
		URL:      asString(args["url"]),
	}, timeout)
	if err != nil {
		return nil, failAgent(err)
	}
	return out, nil
}

func (h *controlHost) BrowserEval(caller string, args map[string]any) (any, error) {
	m, tabID, err := h.scopedTab(caller, args)
	if err != nil {
		return nil, err
	}
	raw, err := m.Evaluate(tabID, asString(args["expression"]))
	if err != nil {
		return nil, failAgent(err)
	}
	return map[string]any{"result": raw}, nil
}

func (h *controlHost) BrowserGetAnnotations(caller string, args map[string]any) (any, error) {
	m, err := h.browser()
	if err != nil {
		return nil, err
	}
	var notes []browser.Note
	if tabID := strings.TrimSpace(asString(args["tabId"])); tabID != "" {
		if _, _, err := h.scopedTab(caller, args); err != nil {
			return nil, err
		}
		notes = m.TabNotes(tabID)
	} else {
		notes = m.Notes(strings.TrimSpace(asString(args["projectId"])))
	}
	out := make([]map[string]any, 0, len(notes))
	for _, n := range notes {
		out = append(out, map[string]any{
			"tabId":          n.TabID,
			"projectId":      n.ProjectID,
			"pageUrl":        n.PageURL,
			"pageTitle":      n.PageTitle,
			"comment":        n.Comment,
			"element":        n.Element,
			"screenshotPath": n.ScreenshotPath,
		})
	}
	return out, nil
}
