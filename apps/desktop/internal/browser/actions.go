package browser

import (
	"fmt"
	"strings"
	"time"
	"unicode/utf8"
)

const defaultEvalTimeout = 10 * time.Second

// SnapshotResult is a compact page summary for agents.
type SnapshotResult struct {
	URL   string           `json:"url"`
	Title string           `json:"title"`
	Text  string           `json:"text"`
	Nodes []SnapshotNode   `json:"nodes"`
	Marks []AnnotationView `json:"annotations,omitempty"`
	// Truncated: the page holds more than this, and Note says what of it.
	Truncated bool   `json:"truncated,omitempty"`
	Note      string `json:"note,omitempty"`
}

// SnapshotNode is one interactive or labeled element.
type SnapshotNode struct {
	Ref     string `json:"ref"`
	Role    string `json:"role"`
	Name    string `json:"name"`
	Tag     string `json:"tag"`
	Href    string `json:"href,omitempty"`
	Value   string `json:"value,omitempty"`
	Visible bool   `json:"visible"`
	// Checked is set for checkboxes and radios.
	Checked  *bool `json:"checked,omitempty"`
	Disabled bool  `json:"disabled,omitempty"`
}

// ActRequest describes a page interaction.
type ActRequest struct {
	Kind     string  `json:"kind"` // click | type | press | scroll | select
	Ref      string  `json:"ref,omitempty"`
	Selector string  `json:"selector,omitempty"`
	Text     string  `json:"text,omitempty"`
	Key      string  `json:"key,omitempty"`
	DeltaX   float64 `json:"deltaX,omitempty"`
	DeltaY   float64 `json:"deltaY,omitempty"`
	Clear    bool    `json:"clear,omitempty"`
	// Submit sends the field's form after typing.
	Submit bool `json:"submit,omitempty"`
}

// AnnotateRequest draws a labeled mark on the page.
type AnnotateRequest struct {
	Ref      string `json:"ref,omitempty"`
	Selector string `json:"selector,omitempty"`
	Label    string `json:"label"`
	Color    string `json:"color,omitempty"`
	Clear    bool   `json:"clear,omitempty"` // clear all marks when true and label empty
}

// AnnotationView is a stored mark returned to agents/UI.
type AnnotationView struct {
	ID       string `json:"id"`
	Ref      string `json:"ref,omitempty"`
	Selector string `json:"selector,omitempty"`
	Label    string `json:"label"`
	Color    string `json:"color,omitempty"`
}

// actionKinds are what browser_act can do, with how each is shown to the user
// (nil when there is nothing to see) and whether it needs an element.
var actionKinds = map[string]struct {
	body         string
	needsElement bool
	show         func(ActRequest) *AgentAction
}{
	"click":  {clickJS, true, shownAs(ActionClick, "")},
	"type":   {typeJS, true, shownAs(ActionType, "Typing")},
	"select": {typeJS, true, shownAs(ActionType, "Choosing")},
	"press":  {pressJS, false, func(r ActRequest) *AgentAction { return &AgentAction{Kind: ActionKey, Label: keyLabel(r.Key)} }},
	"scroll": {scrollJS, false, func(ActRequest) *AgentAction { return nil }},
}

func shownAs(kind ActionKind, label string) func(ActRequest) *AgentAction {
	return func(ActRequest) *AgentAction { return &AgentAction{Kind: kind, Label: label} }
}

// keyLabel names a key. One character is typing; which one stays between the
// agent and the page.
func keyLabel(key string) string {
	if utf8.RuneCountInString(key) == 1 {
		return "Typing"
	}
	return key
}

func (r ActRequest) hasTarget() bool { return r.Ref != "" || r.Selector != "" }

// normalized trims what an agent sent and refuses what can't be done.
func (r ActRequest) normalized() (ActRequest, error) {
	r.Kind = strings.ToLower(strings.TrimSpace(r.Kind))
	r.Ref, r.Selector = strings.TrimSpace(r.Ref), strings.TrimSpace(r.Selector)
	if r.Key != " " {
		r.Key = strings.TrimSpace(r.Key)
	}
	if r.Kind == "" {
		return r, fmt.Errorf("Need an action kind (click, type, press, scroll, select).")
	}
	kind, ok := actionKinds[r.Kind]
	switch {
	case !ok:
		return r, fmt.Errorf("Unknown action %q. Use click, type, press, scroll or select.", r.Kind)
	case kind.needsElement && !r.hasTarget():
		return r, fmt.Errorf("Give the element as \"ref\" (from browser_snapshot) or \"selector\".")
	case r.Kind == "press" && r.Key == "":
		return r, fmt.Errorf("Need a key for press.")
	}
	return r, nil
}

func actJS(req ActRequest) string {
	return script(actionKinds[req.Kind].body, req)
}

func annotateJS(req AnnotateRequest, id string) string {
	color := strings.TrimSpace(req.Color)
	if color == "" {
		color = "#f59e0b"
	}
	label := strings.TrimSpace(req.Label)
	ref := strings.TrimSpace(req.Ref)
	sel := strings.TrimSpace(req.Selector)
	if req.Clear && label == "" && ref == "" && sel == "" {
		return `
  document.querySelectorAll('[data-qterm-annotate]').forEach((el) => {
    el.style.outline = el.getAttribute('data-qterm-outline-prev') || '';
    el.removeAttribute('data-qterm-annotate');
    el.removeAttribute('data-qterm-label');
    el.removeAttribute('data-qterm-color');
    el.removeAttribute('data-qterm-outline-prev');
  });
  document.querySelectorAll('[data-qterm-annotate-badge]').forEach((el) => el.remove());
  return { ok: true, cleared: true };
`
	}
	return script(annotateBodyJS, map[string]string{"ref": ref, "selector": sel, "label": label, "color": color, "id": id})
}

const annotateBodyJS = `
  const { label, color, id } = p;
  const { el, error } = resolve(p);
  if (error) return { error };
  el.setAttribute('data-qterm-outline-prev', el.style.outline || '');
  el.style.outline = '2px solid ' + color;
  el.setAttribute('data-qterm-annotate', id);
  el.setAttribute('data-qterm-label', label);
  el.setAttribute('data-qterm-color', color);
  const rect = el.getBoundingClientRect();
  const badge = document.createElement('div');
  badge.setAttribute('data-qterm-annotate-badge', id);
  badge.style.cssText = 'position:fixed;z-index:2147483647;padding:2px 6px;font:12px/1.2 ui-sans-serif,system-ui,sans-serif;border-radius:4px;pointer-events:none;color:#111;';
  badge.style.background = color;
  document.documentElement.appendChild(badge);
  badge.textContent = label || id;
  badge.style.left = Math.max(0, rect.left) + 'px';
  badge.style.top = Math.max(0, rect.top - 18) + 'px';
  return { id, label, ref: el.getAttribute('data-qterm-ref') || p.ref || '' };
`
