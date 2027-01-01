import { toast } from "sonner";
import { inMacApp } from "@/engine/link";
import { BrowserOpenURL } from "../../../wailsjs/runtime/runtime";
import { BrowserOpen, GetOpenLinksInApp, SetOpenLinksInApp } from "../../../wailsjs/go/main/App";
import { createLatestSettingWriter } from "@/lib/settingsLive";
import { localPort, withPort } from "@/lib/localUrl";
import { openMachinePort } from "@/lib/machinePorts";
import { machineOfPath } from "@/lib/machineNames";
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

type Click = { shiftKey?: boolean; preventDefault?: () => void };

/**
 * Open a web link where the user wants it. Call with the click event. `cwd` is the
 * folder of the session that showed it: on another machine, that machine's
 * localhost is meant, and its port is opened here first.
 */
export function openWebLink(url: string, event?: Click, cwd?: string) {
  event?.preventDefault?.();
  const machineId = machineOfPath(cwd);
  const port = machineId ? localPort(url) : 0;
  if (!port) return show(url, event);
  void openMachinePort(machineId, port, (local) => show(withPort(url, local), event));
}

function show(url: string, event?: Click) {
  // Only the app's window has a browser built in.
  const useApp = inMacApp() && inApp !== !!event?.shiftKey;
  if (localPort(url) && !inMacApp() && !localPort(location.href)) {
    toast.message("That page is on your Mac, and can't be opened from here.");
    return;
  }
  if (!useApp || !/^https?:\/\//i.test(url)) {
    BrowserOpenURL(url);
    return;
  }
  BrowserOpen(browserProjectOf(uiStore.get()), url, true).catch(() => BrowserOpenURL(url));
}
