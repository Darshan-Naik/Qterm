import { inMacApp } from "@/engine/link";
import { BrowserOpenURL } from "../../../wailsjs/runtime/runtime";
import { BrowserOpen, GetOpenLinksInApp, SetOpenLinksInApp } from "../../../wailsjs/go/main/App";
import { createLatestSettingWriter } from "@/lib/settingsLive";
import { uiStore } from "@/store/store";
import { browserProjectOf } from "./project";

const writeOpenLinksInApp = createLatestSettingWriter<boolean>(SetOpenLinksInApp);

// Where a web link from chat or a terminal opens: the built-in browser or
// the system one, per Settings. Shift-click uses the other.

let inApp = true;
const listeners = new Set<() => void>();

export function readLinkSetting() {
  void GetOpenLinksInApp()
    .then((on) => {
      inApp = on !== false;
      for (const fn of listeners) fn();
    })
    .catch(() => {});
}
readLinkSetting();

export function opensLinksInApp(): boolean {
  return inApp;
}

export function subscribeLinkSetting(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export async function setOpensLinksInApp(on: boolean) {
  inApp = on;
  for (const fn of listeners) fn();
  await writeOpenLinksInApp(on);
}

/** Open a web link where the user wants it. Call with the click event. */
export function openWebLink(url: string, event?: { shiftKey?: boolean; preventDefault?: () => void }) {
  event?.preventDefault?.();
  // Only the app's window has a browser built in.
  const useApp = inMacApp() && inApp !== !!event?.shiftKey;
  if (!useApp || !/^https?:\/\//i.test(url)) {
    BrowserOpenURL(url);
    return;
  }
  BrowserOpen(browserProjectOf(uiStore.get()), url, true).catch(() => BrowserOpenURL(url));
}
