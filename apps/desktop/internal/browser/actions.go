package browser

import (
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
	"time"
)

const defaultEvalTimeout = 8 * time.Second

// SnapshotResult is a compact page summary for agents.
type SnapshotResult struct {
	URL   string           `json:"url"`
	Title string           `json:"title"`
	Text  string           `json:"text"`
	Nodes []SnapshotNode   `json:"nodes"`
	Marks []AnnotationView `json:"annotations,omitempty"`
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

func snapshotJS(maxNodes, maxText int) string {
	if maxNodes <= 0 {
		maxNodes = 80
	}
	if maxText <= 0 {
		maxText = 8000
	}
	return fmt.Sprintf(`
  const maxNodes = %d, maxText = %d;
  if (!window.__qtermBrowser) window.__qtermBrowser = { seq: 0, refs: new Map() };
  const store = window.__qtermBrowser;
  const interesting = 'a[href], button, input, select, textarea, summary, [role="button"], [role="link"], [role="textbox"], [contenteditable="true"], [onclick]';
  const nodes = [];
  const seen = new Set();
  const push = (el, roleHint) => {
    if (!el || seen.has(el) || nodes.length >= maxNodes) return;
    seen.add(el);
    store.seq += 1;
    const ref = 'e' + store.seq;
    store.refs.set(ref, el);
    el.setAttribute('data-qterm-ref', ref);
    const style = window.getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    const visible = style.visibility !== 'hidden' && style.display !== 'none' && rect.width + rect.height > 0;
    const name = (el.getAttribute('aria-label') || el.getAttribute('title') || el.innerText || el.value || el.placeholder || '').trim().slice(0, 120);
    nodes.push({
      ref,
      role: roleHint || el.getAttribute('role') || el.tagName.toLowerCase(),
      name,
      tag: el.tagName.toLowerCase(),
      href: el.href || undefined,
      value: (typeof el.value === 'string' ? el.value : '').slice(0, 200) || undefined,
      visible,
    });
  };
  document.querySelectorAll(interesting).forEach((el) => push(el));
  let text = (document.body && (document.body.innerText || document.body.textContent) || '').replace(/\s+\n/g, '\n').trim();
  if (text.length > maxText) text = text.slice(0, maxText);
  const marks = Array.from(document.querySelectorAll('[data-qterm-annotate]')).map((el) => ({
    id: el.getAttribute('data-qterm-annotate') || '',
    ref: el.getAttribute('data-qterm-ref') || undefined,
    label: el.getAttribute('data-qterm-label') || '',
    color: el.getAttribute('data-qterm-color') || undefined,
  }));
  return {
    url: location.href,
    title: document.title || '',
    text,
    nodes,
    annotations: marks,
  };
`, maxNodes, maxText)
}

func actJS(req ActRequest) (string, error) {
	kind := strings.ToLower(strings.TrimSpace(req.Kind))
	if kind == "" {
		return "", fmt.Errorf("Need an action kind (click, type, press, scroll, select).")
	}
	ref := strings.TrimSpace(req.Ref)
	sel := strings.TrimSpace(req.Selector)
	resolve := fmt.Sprintf(`
  const resolve = () => {
    const store = window.__qtermBrowser;
    if (%s) {
      const el = store && store.refs ? store.refs.get(%s) : null;
      if (el && document.contains(el)) return el;
      const byAttr = document.querySelector('[data-qterm-ref=' + JSON.stringify(%s) + ']');
      if (byAttr) return byAttr;
    }
    if (%s) return document.querySelector(%s);
    return null;
  };
`, strconv.FormatBool(ref != ""), strconv.Quote(ref), strconv.Quote(ref),
		strconv.FormatBool(sel != ""), strconv.Quote(sel))

	switch kind {
	case "click":
		return resolve + `
  const el = resolve();
  if (!el) throw new Error('No element matched that ref or selector.');
  el.scrollIntoView({ block: 'center', inline: 'nearest' });
  el.focus?.();
  el.click();
  return { ok: true, kind: 'click', ref: el.getAttribute('data-qterm-ref') || '' };
`, nil
	case "type":
		return resolve + fmt.Sprintf(`
  const el = resolve();
  if (!el) throw new Error('No element matched that ref or selector.');
  el.scrollIntoView({ block: 'center', inline: 'nearest' });
  el.focus?.();
  const text = %s;
  const clear = %s;
  const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
  const desc = Object.getOwnPropertyDescriptor(proto, 'value');
  if (clear && desc && desc.set) desc.set.call(el, '');
  else if (clear) el.value = '';
  if (desc && desc.set) desc.set.call(el, (clear ? '' : (el.value || '')) + text);
  else if ('value' in el) el.value = (clear ? '' : (el.value || '')) + text;
  else if (el.isContentEditable) {
    if (clear) el.textContent = '';
    el.textContent = (el.textContent || '') + text;
  }
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return { ok: true, kind: 'type', ref: el.getAttribute('data-qterm-ref') || '' };
`, strconv.Quote(req.Text), strconv.FormatBool(req.Clear)), nil
	case "press":
		key := strings.TrimSpace(req.Key)
		if key == "" {
			return "", fmt.Errorf("Need a key for press.")
		}
		return resolve + fmt.Sprintf(`
  const el = resolve() || document.activeElement || document.body;
  el.focus?.();
  const key = %s;
  const opts = { key, code: key, bubbles: true, cancelable: true };
  el.dispatchEvent(new KeyboardEvent('keydown', opts));
  el.dispatchEvent(new KeyboardEvent('keypress', opts));
  el.dispatchEvent(new KeyboardEvent('keyup', opts));
  return { ok: true, kind: 'press', key };
`, strconv.Quote(key)), nil
	case "scroll":
		return resolve + fmt.Sprintf(`
  const el = resolve() || document.scrollingElement || document.documentElement;
  const dx = %g, dy = %g;
  if (el === document.scrollingElement || el === document.documentElement || el === document.body) {
    window.scrollBy(dx, dy);
  } else {
    el.scrollBy(dx, dy);
  }
  return { ok: true, kind: 'scroll', deltaX: dx, deltaY: dy };
`, req.DeltaX, req.DeltaY), nil
	case "select":
		return resolve + fmt.Sprintf(`
  const el = resolve();
  if (!el) throw new Error('No element matched that ref or selector.');
  const value = %s;
  el.value = value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return { ok: true, kind: 'select', value };
`, strconv.Quote(req.Text)), nil
	default:
		return "", fmt.Errorf("Unknown action %q.", kind)
	}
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
	return fmt.Sprintf(`
  const ref = %s, sel = %s, label = %s, color = %s, id = %s;
  let el = null;
  const store = window.__qtermBrowser;
  if (ref && store && store.refs) el = store.refs.get(ref);
  if ((!el || !document.contains(el)) && ref) el = document.querySelector('[data-qterm-ref=' + JSON.stringify(ref) + ']');
  if (!el && sel) el = document.querySelector(sel);
  if (!el) throw new Error('No element matched that ref or selector.');
  el.setAttribute('data-qterm-outline-prev', el.style.outline || '');
  el.style.outline = '2px solid ' + color;
  el.setAttribute('data-qterm-annotate', id);
  el.setAttribute('data-qterm-label', label);
  el.setAttribute('data-qterm-color', color);
  const rect = el.getBoundingClientRect();
  let badge = document.querySelector('[data-qterm-annotate-badge="' + id + '"]');
  if (!badge) {
    badge = document.createElement('div');
    badge.setAttribute('data-qterm-annotate-badge', id);
    badge.style.cssText = 'position:fixed;z-index:2147483647;padding:2px 6px;font:12px/1.2 ui-sans-serif,system-ui,sans-serif;border-radius:4px;pointer-events:none;color:#111;background:' + color + ';';
    document.documentElement.appendChild(badge);
  }
  badge.textContent = label || id;
  badge.style.left = Math.max(0, rect.left) + 'px';
  badge.style.top = Math.max(0, rect.top - 18) + 'px';
  return { ok: true, id, label, ref: el.getAttribute('data-qterm-ref') || ref || '' };
`, strconv.Quote(ref), strconv.Quote(sel), strconv.Quote(label), strconv.Quote(color), strconv.Quote(id))
}

// DecodeSnapshot unmarshals a snapshot payload.
func DecodeSnapshot(raw json.RawMessage) (SnapshotResult, error) {
	var out SnapshotResult
	if len(raw) == 0 || string(raw) == "null" {
		return out, fmt.Errorf("Empty snapshot.")
	}
	if err := json.Unmarshal(raw, &out); err != nil {
		return out, err
	}
	return out, nil
}
