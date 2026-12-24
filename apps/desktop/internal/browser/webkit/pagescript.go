package webkit

// PageScript runs in every tab's main frame before the page's own scripts. It
// reports console output, uncaught errors, fetch/XHR summaries and the page
// icon to the app as JSON strings. It only observes: it never changes what the
// page does, and swallows its own failures.
const PageScript = `(() => {
  const h = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.qtermBrowser;
  if (!h || window.__qtermPage) return;
  window.__qtermPage = true;
  const send = (m) => { try { h.postMessage(JSON.stringify(m)); } catch (e) {} };
  const fmt = (v) => {
    if (typeof v === 'string') return v;
    if (v instanceof Error) return v.stack || String(v);
    try { return JSON.stringify(v); } catch (e) { return String(v); }
  };
  for (const level of ['log', 'info', 'warn', 'error', 'debug']) {
    const orig = console[level];
    console[level] = function (...args) {
      try { send({ k: 'console', level, text: args.map(fmt).join(' ').slice(0, 4000) }); } catch (e) {}
      return orig.apply(this, args);
    };
  }
  window.addEventListener('error', (e) => {
    send({ k: 'console', level: 'error', text: String(e.message || 'Error'), source: e.filename ? e.filename + ':' + e.lineno : '' });
  });
  window.addEventListener('unhandledrejection', (e) => {
    send({ k: 'console', level: 'error', text: 'Unhandled rejection: ' + fmt(e.reason) });
  });
  // Requests are told of when they start and again when they end. Their
  // headers and bodies stay with the page, asked for one at a time through
  // __qtermNet; the oldest go first.
  const MAX_HELD = 120, MAX_SENT = 8000, MAX_BODY = 60000;
  const page = Math.random().toString(36).slice(2, 6);
  const held = new Map();
  let seq = 0;
  const abs = (u) => { try { return new URL(u, location.href).href; } catch (e) { return String(u); } };
  const pairs = (headers) => { const out = {}; try { new Headers(headers || {}).forEach((v, k) => { out[k] = v; }); } catch (e) {} return out; };
  const cut = (text, max) => text.length > max ? text.slice(0, max) + '\n… (cut)' : text;
  const sent = (body) => {
    if (body == null) return '';
    if (typeof body === 'string') return cut(body, MAX_SENT);
    if (body instanceof URLSearchParams) return cut(String(body), MAX_SENT);
    if (body instanceof FormData) return cut(Array.from(body.entries()).map(([k, v]) => k + '=' + (typeof v === 'string' ? v : '(file ' + v.name + ')')).join('\n'), MAX_SENT);
    return '(binary)';
  };
  const isText = (type) => !type || /^(text\/(?!event-stream)|application\/([\w.-]+\+)?(json|xml|javascript|x-www-form-urlencoded|graphql))/i.test(type);
  const begin = (method, url, type, requestHeaders, postData) => {
    const id = page + '-' + (++seq);
    const started = performance.now();
    const detail = { requestHeaders, postData, responseHeaders: {}, body: '', bodyNote: 'Still loading.' };
    held.set(id, detail);
    if (held.size > MAX_HELD) held.delete(held.keys().next().value);
    const entry = { k: 'net', id, method, url, type, status: 0 };
    send({ ...entry, pending: true });
    return { detail, end: (change) => send({ ...entry, ...change, ms: Math.round(performance.now() - started) }) };
  };
  Object.defineProperty(window, '__qtermNet', { value: (id) => held.get(id) || null });
  const readSome = async (res) => {
    const reader = res.body && res.body.getReader();
    if (!reader) return '';
    const decoder = new TextDecoder();
    let text = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      text += decoder.decode(value, { stream: true });
      if (text.length > MAX_BODY) { reader.cancel().catch(() => {}); return cut(text, MAX_BODY); }
    }
  };
  const of = window.fetch;
  if (of) {
    window.fetch = function (input, init) {
      let call;
      try {
        const asked = input && typeof input === 'object' && !(input instanceof URL) ? input : null;
        const method = String((init && init.method) || (asked && asked.method) || 'GET').toUpperCase();
        call = begin(method, abs(asked ? asked.url : input), 'fetch', pairs((init && init.headers) || (asked && asked.headers)), sent(init && init.body));
      } catch (e) {
        return of.apply(this, arguments);
      }
      return of.apply(this, arguments).then((res) => {
        try {
          const type = res.headers.get('content-type') || '';
          call.detail.responseHeaders = pairs(res.headers);
          call.end({ status: res.status, sizeBytes: Number(res.headers.get('content-length')) || undefined });
          if (res.type === 'opaque') call.detail.bodyNote = 'The browser keeps this response from the page.';
          else if (!isText(type)) call.detail.bodyNote = 'Not text (' + type + ').';
          else readSome(res.clone()).then((text) => { call.detail.body = text; call.detail.bodyNote = ''; }, () => { call.detail.bodyNote = 'The response was cut off.'; });
        } catch (e) {}
        return res;
      }, (err) => {
        call.detail.bodyNote = 'No response.';
        call.end({ error: err && err.name === 'AbortError' ? 'cancelled' : String(err && err.message || err) });
        throw err;
      });
    };
  }
  const XO = XMLHttpRequest.prototype.open;
  const XH = XMLHttpRequest.prototype.setRequestHeader;
  const XS = XMLHttpRequest.prototype.send;
  const asks = new WeakMap();
  XMLHttpRequest.prototype.open = function (method, url) {
    asks.set(this, { method: String(method || 'GET').toUpperCase(), url: abs(url), headers: {} });
    return XO.apply(this, arguments);
  };
  XMLHttpRequest.prototype.setRequestHeader = function (name, value) {
    const q = asks.get(this);
    if (q) q.headers[String(name).toLowerCase()] = String(value);
    return XH.apply(this, arguments);
  };
  XMLHttpRequest.prototype.send = function (body) {
    const q = asks.get(this);
    if (q) {
      try {
        const call = begin(q.method, q.url, 'xhr', q.headers, sent(body));
        let aborted = false;
        this.addEventListener('abort', () => { aborted = true; });
        this.addEventListener('loadend', () => {
          const readable = this.responseType === '' || this.responseType === 'text';
          const text = readable ? this.responseText || '' : this.responseType === 'json' && this.response != null ? JSON.stringify(this.response) : '';
          for (const line of (this.getAllResponseHeaders() || '').trim().split(/[\r\n]+/)) {
            const at = line.indexOf(':');
            if (at > 0) call.detail.responseHeaders[line.slice(0, at).toLowerCase()] = line.slice(at + 1).trim();
          }
          call.detail.body = cut(text, MAX_BODY);
          call.detail.bodyNote = this.status === 0 ? 'No response.' : readable || this.responseType === 'json' ? '' : 'Not text (' + this.responseType + ').';
          call.end({ status: this.status, sizeBytes: text.length || undefined, error: aborted ? 'cancelled' : this.status === 0 ? 'Request failed' : undefined });
        });
      } catch (e) {}
    }
    return XS.apply(this, arguments);
  };
  const meta = () => {
    const link = document.querySelector('link[rel~="icon"], link[rel="apple-touch-icon"]');
    let icon = link && link.href;
    if (!icon && /^https?:/.test(location.protocol)) icon = location.origin + '/favicon.ico';
    send({ k: 'meta', favicon: icon || '', page });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', meta, { once: true });
  else meta();
})();`
