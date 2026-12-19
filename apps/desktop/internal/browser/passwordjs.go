package browser

// PasswordScript runs in every tab's top-level page, in a script world of its
// own so the page can neither see it nor call it. It notices sign-ins being
// made and offers saved ones; passwords only reach it after the user picks an
// account in its menu.
const PasswordScript = `(() => {
  if (window.__qtermPasswords) return;
  const handler = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.qtermPasswords;
  if (!handler) return;
  const post = (m) => { try { handler.postMessage(JSON.stringify(m)); } catch (_) {} };

  let accounts = null;
  let asked = false;
  let menu = null;
  let menuFor = null;
  let lastCapture = 0;
  let filling = false;

  const visible = (el) => {
    if (!el || el.disabled || el.readOnly) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const s = getComputedStyle(el);
    return s.visibility !== 'hidden' && s.display !== 'none';
  };
  const passwordFields = () => Array.from(document.querySelectorAll('input[type=password]')).filter(visible);
  const textLike = (el) => el && el.tagName === 'INPUT' &&
    ['text', 'email', 'tel', ''].includes((el.getAttribute('type') || '').toLowerCase()) && visible(el);
  const usernameHint = (el) => {
    const s = ((el.autocomplete || '') + ' ' + (el.name || '') + ' ' + (el.id || '') + ' ' + (el.type || '')).toLowerCase();
    return /user|email|login|account|identifier|phone/.test(s);
  };

  // The username field for a password field: the closest text-like input
  // before it in the same form, else in the page.
  const usernameFor = (pw) => {
    const scope = (pw && pw.form) || document;
    const inputs = Array.from(scope.querySelectorAll('input')).filter(textLike);
    if (!pw) return inputs.find(usernameHint) || null;
    let best = null;
    for (const el of inputs) {
      if (el.compareDocumentPosition(pw) & Node.DOCUMENT_POSITION_FOLLOWING) best = el;
    }
    return best || inputs.find(usernameHint) || null;
  };
  // A page asking for the username alone, before the password step.
  const identifierField = () => {
    const el = Array.from(document.querySelectorAll('input')).filter(textLike).find((e) => {
      const ac = (e.autocomplete || '').toLowerCase();
      return ac.includes('username') || ac.includes('email') || (usernameHint(e) && e.type !== 'tel');
    });
    return el || null;
  };

  const setValue = (el, v) => {
    if (!el) return;
    const proto = Object.getPrototypeOf(el);
    const desc = Object.getOwnPropertyDescriptor(proto, 'value') || Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
    el.focus();
    if (desc && desc.set) desc.set.call(el, v); else el.value = v;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };

  const closeMenu = () => { if (menu) { menu.remove(); menu = null; menuFor = null; } };

  const showMenu = (field) => {
    if (!accounts || !accounts.length) return;
    if (menu && menuFor === field) return;
    closeMenu();
    const host = document.createElement('div');
    host.style.cssText = 'all:initial;position:fixed;z-index:2147483647;';
    const root = host.attachShadow({ mode: 'closed' });
    const r = field.getBoundingClientRect();
    const box = document.createElement('div');
    const dark = matchMedia('(prefers-color-scheme: dark)').matches;
    box.style.cssText = 'position:fixed;left:' + Math.round(r.left) + 'px;top:' + Math.round(r.bottom + 4) + 'px;' +
      'min-width:' + Math.max(200, Math.round(r.width)) + 'px;max-width:360px;max-height:220px;overflow:auto;' +
      'font:13px -apple-system,system-ui,sans-serif;border-radius:8px;padding:4px;' +
      'box-shadow:0 6px 24px rgba(0,0,0,.18);' +
      (dark ? 'background:#26262a;color:#e8e8ea;border:1px solid #3a3a40;' : 'background:#fff;color:#1c1c1e;border:1px solid #e3e3e6;');
    for (const a of accounts) {
      const row = document.createElement('div');
      row.textContent = a.username || '(no username)';
      row.style.cssText = 'padding:6px 10px;border-radius:5px;cursor:default;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
      row.addEventListener('mouseenter', () => { row.style.background = dark ? '#34343a' : '#f0f0f3'; });
      row.addEventListener('mouseleave', () => { row.style.background = ''; });
      row.addEventListener('mousedown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        closeMenu();
        post({ k: 'fill', id: a.id, withPassword: passwordFields().length > 0 });
      });
      box.appendChild(row);
    }
    root.appendChild(box);
    document.documentElement.appendChild(host);
    menu = host;
    menuFor = field;
  };

  const askAccounts = () => {
    if (asked) return;
    asked = true;
    post({ k: 'accounts' });
  };

  const focusable = (el) => el && el.tagName === 'INPUT' &&
    (el.type === 'password' || (textLike(el) && (usernameFor(passwordFields()[0]) === el || el === identifierField())));

  document.addEventListener('focusin', (e) => {
    const el = e.target;
    if (filling) return;
    if (!focusable(el)) { closeMenu(); return; }
    askAccounts();
    if (accounts) showMenu(el);
  }, true);
  document.addEventListener('mousedown', (e) => { if (menu && e.target !== menuFor) closeMenu(); }, true);
  window.addEventListener('scroll', closeMenu, true);
  window.addEventListener('resize', closeMenu);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); }, true);

  // A sign-in being made: the form is submitted, a button pressed, or Enter
  // typed in its fields.
  const capture = () => {
    const pws = passwordFields().filter((p) => p.value);
    if (pws.length) {
      // On a change-password form the last field is the new password.
      const pw = pws[pws.length - 1];
      const user = usernameFor(pws[0]);
      lastCapture = Date.now();
      post({ k: 'submitted', username: user ? user.value : '', password: pw.value });
      return;
    }
    const id = identifierField();
    if (id && id.value) post({ k: 'username', username: id.value });
  };
  document.addEventListener('submit', capture, true);
  document.addEventListener('click', (e) => {
    const b = e.target && e.target.closest && e.target.closest('button, input[type=submit], input[type=button], [role=button]');
    if (b) capture();
  }, true);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target && e.target.tagName === 'INPUT') capture();
  }, true);

  // Pages that sign in without navigating: the password fields go away.
  // Checked at most a few times a second, however busy the page is.
  let pending = null;
  const check = () => {
    pending = null;
    const has = passwordFields().length > 0;
    if (has) askAccounts();
    if (lastCapture && !has && Date.now() - lastCapture < 60000) {
      lastCapture = 0;
      post({ k: 'settled' });
    }
  };
  const watch = new MutationObserver(() => { if (!pending) pending = setTimeout(check, 300); });
  watch.observe(document.documentElement, { childList: true, subtree: true });
  if (passwordFields().length) askAccounts();

  window.__qtermPasswords = {
    receive(m) {
      if (!m || m.origin !== location.origin.toLowerCase()) return;
      if (m.k === 'accounts') {
        accounts = m.accounts || [];
        const el = document.activeElement;
        if (focusable(el)) showMenu(el);
      } else if (m.k === 'fill') {
        const pw = passwordFields()[0];
        const user = pw ? usernameFor(pw) : identifierField();
        filling = true;
        try {
          if (user && m.username) setValue(user, m.username);
          if (pw && m.password) setValue(pw, m.password);
        } finally {
          filling = false;
        }
      }
    },
  };
})();`
