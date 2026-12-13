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
  let seq = 0;
  const net = (entry) => send(Object.assign({ k: 'net' }, entry));
  const abs = (u) => { try { return new URL(u, location.href).href; } catch (e) { return String(u); } };
  const of = window.fetch;
  if (of) {
    window.fetch = function (input, init) {
      const id = 'r' + (++seq);
      const started = performance.now();
      const method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();
      const url = abs(typeof input === 'string' || input instanceof URL ? input : input && input.url);
      return of.apply(this, arguments).then((res) => {
        const len = Number(res.headers.get('content-length')) || undefined;
        net({ id, method, url, status: res.status, type: 'fetch', sizeBytes: len, ms: Math.round(performance.now() - started) });
        return res;
      }, (err) => {
        net({ id, method, url, status: 0, type: 'fetch', error: String(err && err.message || err), ms: Math.round(performance.now() - started) });
        throw err;
      });
    };
  }
  const XO = XMLHttpRequest.prototype.open;
  const XS = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (method, url) {
    this.__q = { method: String(method || 'GET').toUpperCase(), url: abs(url) };
    return XO.apply(this, arguments);
  };
  XMLHttpRequest.prototype.send = function () {
    const q = this.__q;
    if (q) {
      const id = 'r' + (++seq);
      const started = performance.now();
      this.addEventListener('loadend', () => {
        let size;
        try { size = this.responseType === '' || this.responseType === 'text' ? (this.responseText || '').length : undefined; } catch (e) {}
        net({ id, method: q.method, url: q.url, status: this.status, type: 'xhr', sizeBytes: size, error: this.status === 0 ? 'Request failed' : undefined, ms: Math.round(performance.now() - started) });
      });
    }
    return XS.apply(this, arguments);
  };
  const meta = () => {
    const link = document.querySelector('link[rel~="icon"], link[rel="apple-touch-icon"]');
    let icon = link && link.href;
    if (!icon && /^https?:/.test(location.protocol)) icon = location.origin + '/favicon.ico';
    send({ k: 'meta', favicon: icon || '' });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', meta, { once: true });
  else meta();
})();`
