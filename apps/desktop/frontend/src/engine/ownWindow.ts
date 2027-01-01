/**
 * What a page in a browser keeps to itself while the app's window is open too.
 * Both are joined to the same engine, which takes what these say as the
 * window's: which tab is in front, what is laid out where, what its menus do.
 */

/** The number the bindings call a method by: a hash of its full name. */
export function callNumber(name: string): number {
  let h = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(`main.App.${name}`)) h = Math.imul(h ^ byte, 0x01000193) >>> 0;
  return h;
}

const LAYOUT = "qterm.browser.layout.";

const own: Record<string, (args: unknown[], store: Storage) => unknown> = {
  GetLayout: ([key], store) => JSON.parse(store.getItem(LAYOUT + String(key)) ?? "null"),
  SaveLayout: ([key, layout], store) => {
    store.setItem(LAYOUT + String(key), JSON.stringify(layout));
  },
  SaveActiveScope: () => undefined,
  SetFocusedSession: () => undefined,
  ReportThemes: () => undefined,
  ReportWindowSetting: () => undefined,
  KeepTabsForRestart: () => undefined,
  TabsAfterRestart: () => "",
  OpenPanelWindows: () => [],
};

const byNumber = new Map(Object.keys(own).map((name) => [callNumber(name), own[name]]));

/** Answers a call here when it is the window's own business. */
export function answerHere(method: string | number, args: unknown[], store: Storage): { result: unknown } | null {
  const answer = typeof method === "number" ? byNumber.get(method) : own[method.slice(method.lastIndexOf(".") + 1)];
  return answer ? { result: answer(args, store) } : null;
}

const WINDOW_EVENTS =
  /^(window:|panel:|bot-|quick-entry:|notch:|workspace:|deeplink:|app:(?!theme$|ready$)|browser:(open-panel|agent-opened)$)/;

/** An event meant for the app's window: its menus, its panels, where to go. */
export const isForTheWindow = (event: string): boolean => WINDOW_EVENTS.test(event);
