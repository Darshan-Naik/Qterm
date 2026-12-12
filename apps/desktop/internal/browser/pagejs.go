package browser

import (
	"fmt"
	"strconv"
)

// The scripts below run in the isolated world of a tab (see Manager.eval):
// they share the page's DOM but none of its globals, and a page's CSP doesn't
// apply to them. Element refs live on window.__qtermBrowser in that world and
// as data-qterm-ref attributes on the elements.

const resolveTargetJS = `
  const __resolve = (ref, sel) => {
    const store = window.__qtermBrowser;
    if (ref) {
      const el = store && store.refs ? store.refs.get(ref) : null;
      if (el && document.contains(el)) return el;
      const byAttr = document.querySelector('[data-qterm-ref=' + JSON.stringify(ref) + ']');
      if (byAttr) return byAttr;
    }
    if (sel) return document.querySelector(sel);
    return null;
  };
`

// SnapshotOptions shapes browser_snapshot.
type SnapshotOptions struct {
	MaxNodes        int
	MaxText         int
	InteractiveOnly bool
	Selector        string
}

func snapshotJS(o SnapshotOptions) string {
	if o.MaxNodes <= 0 {
		o.MaxNodes = 150
	}
	if o.MaxText <= 0 {
		o.MaxText = 8000
	}
	return fmt.Sprintf(`
  const maxNodes = %d, maxText = %d, interactiveOnly = %t, scopeSel = %s;
  const root = scopeSel ? document.querySelector(scopeSel) : document.body;
  if (!root) throw new Error('Nothing on the page matches that selector.');
  window.__qtermBrowser = { seq: 0, refs: new Map() };
  const store = window.__qtermBrowser;
  document.querySelectorAll('[data-qterm-ref]').forEach((el) => el.removeAttribute('data-qterm-ref'));
  const interesting = 'a[href], button, input, select, textarea, summary, [role="button"], [role="link"], [role="tab"], [role="menuitem"], [role="checkbox"], [role="switch"], [role="textbox"], [role="combobox"], [contenteditable="true"], [onclick]' + (interactiveOnly ? '' : ', h1, h2, h3, h4, [role="heading"], img[alt], [role="alert"], [role="status"]');
  const nodes = [];
  const visibleEl = (el) => {
    const style = window.getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    return style.visibility !== 'hidden' && style.display !== 'none' && rect.width + rect.height > 0;
  };
  for (const el of root.querySelectorAll(interesting)) {
    if (nodes.length >= maxNodes) break;
    const visible = visibleEl(el);
    if (!visible) continue;
    store.seq += 1;
    const ref = 'e' + store.seq;
    store.refs.set(ref, el);
    el.setAttribute('data-qterm-ref', ref);
    const name = (el.getAttribute('aria-label') || el.getAttribute('alt') || el.getAttribute('title') || el.innerText || el.value || el.placeholder || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    nodes.push({
      ref,
      role: el.getAttribute('role') || el.tagName.toLowerCase(),
      name,
      tag: el.tagName.toLowerCase(),
      href: el.href || undefined,
      value: (typeof el.value === 'string' ? el.value : '').slice(0, 200) || undefined,
      visible,
    });
  }
  let text = '';
  if (!interactiveOnly) {
    text = (root.innerText || root.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
    if (text.length > maxText) text = text.slice(0, maxText);
  }
  return { url: location.href, title: document.title || '', text, nodes };
`, o.MaxNodes, o.MaxText, o.InteractiveOnly, strconv.Quote(o.Selector))
}

func readTextJS(selector string, maxText int) string {
	return fmt.Sprintf(`
  const sel = %s;
  const root = sel ? document.querySelector(sel) : document.body;
  if (!root) throw new Error('Nothing on the page matches that selector.');
  const text = (root.innerText || root.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
  return text.slice(0, %d);
`, strconv.Quote(selector), maxText)
}

func waitCheckJS(text, selector string) string {
	return fmt.Sprintf(`
  const text = %s, sel = %s;
  const okText = !text || ((document.body && document.body.innerText) || '').includes(text);
  const okSel = !sel || !!document.querySelector(sel);
  return { url: location.href, matched: okText && okSel };
`, strconv.Quote(text), strconv.Quote(selector))
}

func elementRectJS(ref, selector string) string {
	return resolveTargetJS + fmt.Sprintf(`
  const el = __resolve(%s, %s);
  if (!el) throw new Error('No element matched that ref or selector.');
  el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
`, strconv.Quote(ref), strconv.Quote(selector))
}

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
    post({ k: 'pick', element: {
      selector: selectorOf(el),
      label: label(el),
      text: (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 300),
      html: el.outerHTML.slice(0, 1200),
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

// stopPickJS ends pick mode and drops the highlight of the last pick.
const stopPickJS = `
  if (window.__qtermPick) window.__qtermPick.stop();
  if (window.__qtermPickBox) { window.__qtermPickBox.remove(); window.__qtermPickBox = null; }
  return { ok: true };
`
