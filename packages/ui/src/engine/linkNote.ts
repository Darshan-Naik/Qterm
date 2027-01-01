/** A plain note over everything: shown before there is an app to show one, or once it can't be reached. */
export function showLinkNote(title: string, hint: string): void {
  const id = "qterm-link-note";
  const box = document.getElementById(id) ?? document.body.appendChild(Object.assign(document.createElement("div"), { id }));
  box.setAttribute("role", "status");
  box.style.cssText =
    "position:fixed;inset:0;z-index:2147483647;display:grid;place-content:center;gap:6px;padding:24px;text-align:center;" +
    "font:13px system-ui,sans-serif;background:var(--background,#252525);color:var(--foreground,#fafafa)";
  const head = Object.assign(document.createElement("strong"), { textContent: title });
  const line = Object.assign(document.createElement("span"), { textContent: hint });
  line.style.opacity = "0.75";
  box.replaceChildren(head, line);
}
