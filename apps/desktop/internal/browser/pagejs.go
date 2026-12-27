package browser

import (
	"encoding/json"
	"fmt"
)

// The scripts below run in the isolated world of a tab (see Manager.eval):
// they share the page's DOM but none of its globals, and a page's CSP doesn't
// apply to them. Element refs live on window.__qtermBrowser in that world and
// as data-qterm-ref attributes on the elements.

// script makes a page script: its argument as p, the helpers every one of
// them may use, then body. A body returns { error } for what the agent can
// act on (see Manager.run).
func script(body string, arg any) string {
	raw, err := json.Marshal(arg)
	if err != nil {
		raw = []byte("{}")
	}
	return "  const p = " + string(raw) + ";\n" + helpersJS + body
}

const helpersJS = `
  const find = (sel) => {
    let el = null;
    try { el = document.querySelector(sel); } catch (e) { return { error: 'That is not a valid CSS selector.' }; }
    return el ? { el } : { error: 'Nothing on the page matches that selector.' };
  };
  const resolve = (t) => {
    if (!t.ref) return find(t.selector);
    const store = window.__qtermBrowser;
    const el = store && store.refs ? store.refs.get(t.ref) : null;
    if (el && el.isConnected) return { el };
    return { error: 'Ref "' + t.ref + '" is no longer on the page. Run browser_snapshot again for fresh refs.' };
  };
  const isDisabled = (el) => Boolean(el.disabled) || el.getAttribute('aria-disabled') === 'true';
  const typeable = (el) => {
    if (!el || isDisabled(el) || el.readOnly) return false;
    if (el.isContentEditable || el.tagName === 'TEXTAREA') return true;
    return el.tagName === 'INPUT' && !/^(button|submit|reset|image|checkbox|radio|file|hidden|range|color)$/.test(el.type);
  };
`

// SnapshotOptions shapes browser_snapshot.
type SnapshotOptions struct {
	MaxNodes        int    `json:"maxNodes"`
	MaxText         int    `json:"maxText"`
	InteractiveOnly bool   `json:"interactiveOnly"`
	Selector        string `json:"selector"`
	// MaxChars bounds the elements listed when no MaxNodes was asked for, so a
	// page of long links doesn't fill the agent's context.
	MaxChars int `json:"maxChars"`
}

// What a snapshot holds unless it is asked for more or less.
const (
	snapshotNodes = 500
	snapshotChars = 48000
	snapshotText  = 8000
)

func snapshotJS(o SnapshotOptions) string {
	if o.MaxNodes <= 0 {
		o.MaxNodes, o.MaxChars = snapshotNodes, snapshotChars
	}
	if o.MaxText <= 0 {
		o.MaxText = snapshotText
	}
	return script(snapshotBodyJS, o)
}

// A password's value never leaves the page. What didn't fit is said outright:
// an agent takes a control it isn't told of for one that isn't there.
const snapshotBodyJS = `
  let root = document.body;
  if (p.selector) {
    const found = find(p.selector);
    if (found.error) return found;
    root = found.el;
  }
  window.__qtermBrowser = { seq: 0, refs: new Map() };
  const store = window.__qtermBrowser;
  document.querySelectorAll('[data-qterm-ref]').forEach((el) => el.removeAttribute('data-qterm-ref'));
  const interesting = 'a[href], button, input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="link"], [role="tab"], [role="menuitem"], [role="checkbox"], [role="switch"], [role="radio"], [role="option"], [role="textbox"], [role="combobox"], [contenteditable=""], [contenteditable="true"], [onclick]' + (p.interactiveOnly ? '' : ', h1, h2, h3, h4, [role="heading"], img[alt], [role="alert"], [role="status"]');
  const nodes = [];
  const shown = (el) => {
    const style = window.getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    return style.visibility !== 'hidden' && style.display !== 'none' && rect.width + rect.height > 0;
  };
  const nameOf = (el) => {
    const byId = el.getAttribute('aria-labelledby');
    const labelled = byId && byId.split(/\s+/).map((id) => (document.getElementById(id) || {}).innerText || '').join(' ');
    const label = el.labels && el.labels[0] ? el.labels[0].innerText : '';
    const own = el.tagName === 'INPUT' && /^(button|submit|reset)$/.test(el.type) ? el.value : '';
    return (el.getAttribute('aria-label') || labelled || label || el.getAttribute('alt') || el.getAttribute('title') || (el.tagName === 'SELECT' ? '' : el.innerText) || own || el.placeholder || el.name || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  };
  let chars = 0, left = 0;
  for (const el of root ? root.querySelectorAll(interesting) : []) {
    if (left || nodes.length >= p.maxNodes || (p.maxChars && chars >= p.maxChars)) {
      if (shown(el)) left++;
      continue;
    }
    if (!shown(el)) continue;
    const ref = 'e' + ++store.seq;
    store.refs.set(ref, el);
    el.setAttribute('data-qterm-ref', ref);
    const tag = el.tagName.toLowerCase();
    const toggle = tag === 'input' && (el.type === 'checkbox' || el.type === 'radio');
    const ariaChecked = el.getAttribute('aria-checked');
    nodes.push({
      ref,
      role: el.getAttribute('role') || (tag === 'input' ? 'input[' + el.type + ']' : tag),
      name: nameOf(el),
      tag,
      href: el.href || undefined,
      value: el.type !== 'password' && !toggle && typeof el.value === 'string' ? el.value.slice(0, 200) || undefined : undefined,
      checked: toggle ? el.checked : ariaChecked ? ariaChecked === 'true' : undefined,
      disabled: isDisabled(el) || undefined,
      visible: true,
    });
    if (p.maxChars) chars += JSON.stringify(nodes[nodes.length - 1]).length;
  }
  const full = p.interactiveOnly || !root ? '' : (root.innerText || root.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
  const cut = [];
  if (left) cut.push(left + ' more elements further down are not listed: pass selector for one part of the page, or a higher maxNodes.');
  if (full.length > p.maxText) cut.push('The text is cut short: browser_read_page has the rest.');
  return { url: location.href, title: document.title || '', text: full.slice(0, p.maxText), nodes, truncated: cut.length > 0, note: cut.join(' ') };
`

func readTextJS(selector string, maxText int) string {
	return script(`
  const { el, error } = p.selector ? find(p.selector) : { el: document.body };
  if (error) return { error };
  return { text: el ? (el.innerText || el.textContent || '').replace(/\n{3,}/g, '\n\n').trim().slice(0, p.max) : '' };
`, map[string]any{"selector": selector, "max": maxText})
}

func waitCheckJS(text, selector string) string {
	return script(`
  if (p.selector) {
    try { if (!document.querySelector(p.selector)) return { matched: false }; }
    catch (e) { return { error: 'That is not a valid CSS selector.' }; }
  }
  return { matched: !p.text || ((document.body && document.body.innerText) || '').includes(p.text) };
`, map[string]string{"text": text, "selector": selector})
}

// locateJS brings an element into view and says where it is, as shares of the
// visible page. At once, even on a page that scrolls smoothly: where it is is
// read next.
func locateJS(ref, selector string) string {
	return script(`
  const { el, error } = resolve(p);
  if (error) return { error };
  el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
  const r = el.getBoundingClientRect(), v = window.visualViewport;
  const width = window.innerWidth || 1, height = window.innerHeight || 1;
  return {
    target: { x: (r.left - v.offsetLeft) / width, y: (r.top - v.offsetTop) / height, w: r.width / width, h: r.height / height },
    width, height, scale: v.scale,
    visible: document.visibilityState === 'visible',
    disabled: isDisabled(el),
  };
`, map[string]string{"ref": ref, "selector": selector})
}

// clickJS is what a mouse would leave behind: the whole sequence of events, at
// the element's middle, for pages that listen to any one of them.
const clickJS = `
  const { el, error } = resolve(p);
  if (error) return { error };
  if (isDisabled(el)) return { error: 'That element is disabled.' };
  const r = el.getBoundingClientRect();
  const at = { bubbles: true, cancelable: true, composed: true, view: window, detail: 1, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0 };
  const pointer = { ...at, pointerId: 1, isPrimary: true, pointerType: 'mouse' };
  for (const type of ['pointerover', 'pointermove']) el.dispatchEvent(new PointerEvent(type, pointer));
  for (const type of ['mouseover', 'mousemove']) el.dispatchEvent(new MouseEvent(type, at));
  el.dispatchEvent(new PointerEvent('pointerdown', { ...pointer, buttons: 1 }));
  if (el.dispatchEvent(new MouseEvent('mousedown', { ...at, buttons: 1 })) && el.focus) el.focus({ preventScroll: true });
  el.dispatchEvent(new PointerEvent('pointerup', pointer));
  el.dispatchEvent(new MouseEvent('mouseup', at));
  if (el.isConnected) {
    if (typeof el.click === 'function') el.click();
    else el.dispatchEvent(new MouseEvent('click', at));
  }
  return {};
`

// submitJS sends a field's form the way Enter in it would.
const submitJS = `
  const submit = (el) => {
    if (!el.form) return;
    const button = el.form.querySelector('button:not([type]), [type="submit"]');
    if (!button || !button.disabled) el.form.requestSubmit(button);
  };
`

// typeJS sets a field's value the way typing would leave it, so a framework
// listening for input sees the change.
const typeJS = submitJS + `
  const { el, error } = resolve(p);
  if (error) return { error };
  if (isDisabled(el) || el.readOnly) return { error: 'That field is disabled or read-only.' };
  const changed = () => {
    el.dispatchEvent(new InputEvent('input', { bubbles: true, data: p.text || '', inputType: 'insertText' }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const text = p.text || '';
  if (el.tagName === 'SELECT') {
    const options = Array.from(el.options);
    const option = options.find((o) => o.value === text) || options.find((o) => o.text.trim() === text.trim());
    if (!option) return { error: 'No such option. It has: ' + options.slice(0, 30).map((o) => JSON.stringify(o.text.trim())).join(', ') + '.' };
    if (el.focus) el.focus({ preventScroll: true });
    option.selected = true;
    changed();
  } else if (p.kind === 'select' || !typeable(el)) {
    return { error: p.kind === 'select' ? 'That element is not a select.' : 'That element is not a text field, select, or editable region.' };
  } else {
    if (el.focus) el.focus({ preventScroll: true });
    if (el.isContentEditable) {
      const selection = window.getSelection();
      selection.selectAllChildren(el);
      if (!p.clear) selection.collapseToEnd();
      document.execCommand(text ? 'insertText' : 'delete', false, text);
    } else {
      const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, (p.clear ? '' : el.value) + text);
      changed();
    }
  }
  if (p.submit) {
    let go = true;
    for (const type of ['keydown', 'keypress', 'keyup']) {
      if (!el.dispatchEvent(new KeyboardEvent(type, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true, composed: true }))) go = false;
    }
    if (go) submit(el);
  }
  return {};
`

// pressJS presses a key on whatever has focus. A scripted key only reaches the
// page's listeners, so what the browser itself would do with it follows, unless
// the page took it.
const pressJS = submitJS + `
  let el = document.activeElement || document.body;
  while (el.shadowRoot && el.shadowRoot.activeElement) el = el.shadowRoot.activeElement;
  if (p.ref || p.selector) {
    const found = resolve(p);
    if (found.error) return found;
    el = found.el;
    if (el.focus) el.focus({ preventScroll: true });
  }
  const key = p.key, one = Array.from(key).length === 1;
  const codes = { Enter: 13, Escape: 27, Tab: 9, Backspace: 8, Delete: 46, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Home: 36, End: 35, PageUp: 33, PageDown: 34, ' ': 32 };
  const keyCode = codes[key] || (one ? key.toUpperCase().charCodeAt(0) : 0);
  const code = key === ' ' ? 'Space' : /^[a-z]$/i.test(key) ? 'Key' + key.toUpperCase() : /^[0-9]$/.test(key) ? 'Digit' + key : one ? '' : key;
  const fire = (type) => el.dispatchEvent(new KeyboardEvent(type, { key, code, keyCode, which: keyCode, bubbles: true, cancelable: true, composed: true }));
  let go = fire('keydown');
  if (go && (one || key === 'Enter')) go = fire('keypress');
  const pressable = /^(BUTTON|SUMMARY)$/.test(el.tagName) || (el.tagName === 'INPUT' && /^(button|submit|reset|checkbox|radio)$/.test(el.type));
  if (go && key === 'Enter') {
    if (el.isContentEditable) document.execCommand('insertParagraph');
    else if (el.tagName === 'TEXTAREA') document.execCommand('insertText', false, '\n');
    else if (pressable || (el.tagName === 'A' && el.href)) el.click();
    else submit(el);
  } else if (go && key === ' ' && pressable) el.click();
  else if (go && one && typeable(el)) document.execCommand('insertText', false, key);
  else if (go && key === 'Backspace' && typeable(el)) document.execCommand('delete');
  else if (go && key === 'Delete' && typeable(el)) document.execCommand('forwardDelete');
  else if (go && key === 'Tab') {
    const stops = Array.from(document.querySelectorAll('a[href], button, input, select, textarea, summary, [tabindex], [contenteditable="true"]')).filter((s) => s.tabIndex >= 0 && !isDisabled(s) && s.getClientRects().length > 0);
    const next = stops[(stops.indexOf(el) + 1) % (stops.length || 1)];
    if (next) next.focus();
  }
  fire('keyup');
  return {};
`

const scrollJS = `
  let el = document.scrollingElement || document.documentElement;
  if (p.ref || p.selector) {
    const found = resolve(p);
    if (found.error) return found;
    el = found.el;
  }
  const by = { left: p.deltaX || 0, top: p.deltaY || 0, behavior: 'instant' };
  const page = el === document.scrollingElement || el === document.documentElement || el === document.body;
  (page ? window : el).scrollBy(by);
  return page ? { scrollX: Math.round(window.scrollX), scrollY: Math.round(window.scrollY) } : { scrollX: Math.round(el.scrollLeft), scrollY: Math.round(el.scrollTop) };
`

// pickJS lets the user point at an element: hovering outlines it, a click
// picks it (the click never reaches the page) and Escape cancels. The pick is
// posted from this isolated world, which the app trusts and the page can't
// reach.
const pickJS = `
  const w = window;
  if (w.__qtermPick) w.__qtermPick.stop();
  const post = (m) => w.webkit.messageHandlers.qtermBrowser.postMessage(JSON.stringify(m));
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;border:2px solid #8b5cf6;background:rgba(139,92,246,0.12);border-radius:3px;transition:all 60ms ease-out;display:none';
  const tag = document.createElement('div');
  tag.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;padding:2px 6px;border-radius:4px;background:#8b5cf6;color:#fff;font:11px/1.4 ui-sans-serif,system-ui,sans-serif;display:none';
  document.documentElement.append(box, tag);
  const label = (el) => {
    let s = el.tagName.toLowerCase();
    if (el.id) s += '#' + el.id;
    const cls = (typeof el.className === 'string' ? el.className : '').trim().split(/\s+/).filter(Boolean).slice(0, 2);
    if (cls.length) s += '.' + cls.join('.');
    return s;
  };
  const selectorOf = (el) => {
    if (el.id && document.querySelectorAll('#' + CSS.escape(el.id)).length === 1) return '#' + CSS.escape(el.id);
    const parts = [];
    let cur = el;
    while (cur && cur.nodeType === 1 && cur !== document.documentElement && parts.length < 6) {
      let part = cur.tagName.toLowerCase();
      const testId = cur.getAttribute('data-testid');
      if (testId) { parts.unshift(part + '[data-testid=' + JSON.stringify(testId) + ']'); break; }
      const parent = cur.parentElement;
      if (parent) {
        const same = Array.from(parent.children).filter((c) => c.tagName === cur.tagName);
        if (same.length > 1) part += ':nth-of-type(' + (same.indexOf(cur) + 1) + ')';
      }
      parts.unshift(part);
      cur = parent;
    }
    return parts.join(' > ');
  };
  const styleKeys = ['color', 'background-color', 'font-size', 'font-weight', 'font-family', 'padding', 'margin', 'display', 'border-radius', 'width', 'height'];
  let current = null;
  const show = (el) => {
    current = el;
    const r = el.getBoundingClientRect();
    Object.assign(box.style, { display: 'block', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    tag.textContent = label(el);
    Object.assign(tag.style, { display: 'block', left: Math.max(0, r.left) + 'px', top: Math.max(0, r.top - 20) + 'px' });
  };
  const onMove = (e) => {
    const el = document.elementFromPoint(e.clientX, e.clientY);
    if (el && el !== box && el !== tag && el !== current) show(el);
  };
  const swallow = (e) => { e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); };
  const onClick = (e) => {
    swallow(e);
    const el = current || document.elementFromPoint(e.clientX, e.clientY);
    if (!el) return;
    const cs = getComputedStyle(el);
    const styles = {};
    for (const k of styleKeys) styles[k] = cs.getPropertyValue(k);
    const r = el.getBoundingClientRect();
    stop(true);
    const html = el.outerHTML.slice(0, 1200);
    // For componentJS, which can see this element only through the DOM.
    el.setAttribute('data-qterm-picked', '');
    post({ k: 'pick', element: {
      selector: selectorOf(el),
      label: label(el),
      text: (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 300),
      html,
      styles,
      rect: { x: r.left, y: r.top, w: r.width, h: r.height },
    } });
  };
  const onKey = (e) => {
    if (e.key === 'Escape') { swallow(e); stop(); post({ k: 'pick-cancel' }); }
  };
  const stop = (keepBox) => {
    document.removeEventListener('mousemove', onMove, true);
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('mousedown', swallow, true);
    document.removeEventListener('mouseup', swallow, true);
    document.removeEventListener('keydown', onKey, true);
    tag.remove();
    if (keepBox) { w.__qtermPickBox = box; } else { box.remove(); }
    w.__qtermPick = null;
  };
  document.addEventListener('mousemove', onMove, true);
  document.addEventListener('click', onClick, true);
  document.addEventListener('mousedown', swallow, true);
  document.addEventListener('mouseup', swallow, true);
  document.addEventListener('keydown', onKey, true);
  w.__qtermPick = { stop };
  return { ok: true };
`

// componentJS says which component drew the element just picked, and the file it
// is in. That is on the page's own objects, so it runs in the page's world,
// where a development build of React keeps both.
const componentJS = `
  const el = document.querySelector('[data-qterm-picked]');
  if (!el) return null;
  el.removeAttribute('data-qterm-picked');
  const key = Object.keys(el).find((k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$'));
  if (!key) return null;
  const nameOf = (type) => {
    if (!type || typeof type === 'string') return '';
    return type.displayName || type.name || nameOf(type.render || type.type);
  };
  // The first frame outside React and the packages: "at App (http://…/App.tsx:12:5)"
  // or "App@http://…/App.tsx:12:5".
  const frameOf = (stack) => {
    for (const line of stack.split('\n')) {
      if (/node_modules|react-dom|react_jsx|jsx-dev-runtime|chunk-/.test(line)) continue;
      const at = line.match(/((?:https?|file|webpack-internal):[^)\s]+)\)?\s*$/);
      if (at) return at[1].replace(/\?[^:]*/, '');
    }
    return '';
  };
  const names = [];
  let source = '';
  for (let fiber = el[key]; fiber && names.length < 3; fiber = fiber.return) {
    if (!source && fiber._debugSource && fiber._debugSource.fileName) source = fiber._debugSource.fileName + ':' + fiber._debugSource.lineNumber;
    if (!source && fiber._debugStack && typeof fiber._debugStack.stack === 'string') source = frameOf(fiber._debugStack.stack);
    const name = nameOf(fiber.type);
    if (/^[A-Z]/.test(name)) names.push(name);
  }
  return names.length ? { component: names.join(' < '), source } : null;
`

// stopPickJS ends pick mode and drops the highlight of the last pick.
const stopPickJS = `
  if (window.__qtermPick) window.__qtermPick.stop();
  if (window.__qtermPickBox) { window.__qtermPickBox.remove(); window.__qtermPickBox = null; }
  return { ok: true };
`

type notePin struct {
	Number   int    `json:"n"`
	Selector string `json:"selector"`
	Label    string `json:"label"`
}

// syncPinsJS places small numbered badges on elements that have pending notes
// so the page matches the annotation tray.
func syncPinsJS(pinsJSON string) string {
	return fmt.Sprintf(`
  const pins = %s;
  const hostId = '__qterm_note_pins__';
  const prev = document.getElementById(hostId);
  if (prev) prev.remove();
  if (window.__qtermPinsCleanup) {
    window.__qtermPinsCleanup();
    window.__qtermPinsCleanup = null;
  }
  if (!Array.isArray(pins) || pins.length === 0) return { ok: true };
  const host = document.createElement('div');
  host.id = hostId;
  host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483645';
  const items = [];
  for (const p of pins) {
    if (!p || !p.selector) continue;
    let el = null;
    try { el = document.querySelector(p.selector); } catch { continue; }
    if (!el) continue;
    const badge = document.createElement('div');
    badge.textContent = String(p.n);
    badge.style.cssText = 'position:fixed;min-width:18px;height:18px;padding:0 5px;border-radius:9999px;background:#6366f1;color:#fff;font:700 10.5px/18px ui-sans-serif,system-ui,sans-serif;text-align:center;box-shadow:0 2px 6px rgba(0,0,0,0.35);border:1.5px solid rgba(255,255,255,0.9);transform:translate(-50%%,-50%%);pointer-events:none';
    host.appendChild(badge);
    items.push({ el, badge });
  }
  if (items.length === 0) return { ok: true };
  document.documentElement.appendChild(host);
  const place = () => {
    for (const item of items) {
      if (!document.contains(item.el)) { item.badge.style.display = 'none'; continue; }
      const r = item.el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) { item.badge.style.display = 'none'; continue; }
      item.badge.style.display = 'block';
      item.badge.style.left = Math.max(10, Math.min(window.innerWidth - 10, r.left + 6)) + 'px';
      item.badge.style.top = Math.max(10, Math.min(window.innerHeight - 10, r.top + 6)) + 'px';
    }
  };
  place();
  window.addEventListener('scroll', place, true);
  window.addEventListener('resize', place);
  window.__qtermPinsCleanup = () => {
    window.removeEventListener('scroll', place, true);
    window.removeEventListener('resize', place);
  };
  return { ok: true };
`, pinsJSON)
}
