import { toast } from "sonner";
import {
  BrowserClose,
  BrowserCommand,
  BrowserDock,
  BrowserFocus,
  BrowserNavigate,
  BrowserOpen,
  BrowserPopOut,
} from "../../../wailsjs/go/main/App";
import { errorText } from "./address";
import { refreshBrowserTabs, selectTabLocally } from "./tabsStore";
import type { BrowserTab } from "./types";

// Panel actions shared by the toolbar, the menu, shortcuts and links.

export async function openInBrowserTab(projectId: string, input: string): Promise<BrowserTab | null> {
  try {
    return ((await BrowserOpen(projectId, input, false)) as BrowserTab | null) ?? null;
  } catch (e) {
    toast.error(errorText(e, "Couldn't open that page"));
    return null;
  }
}

export async function navigateTab(tabId: string, input: string) {
  try {
    await BrowserNavigate(tabId, input);
  } catch (e) {
    toast.error(errorText(e, "Couldn't open that page"));
  }
}

export function runTabCommand(tabId: string, command: "back" | "forward" | "reload" | "stop" | "hard-reload") {
  BrowserCommand(tabId, command).catch((e) => toast.error(errorText(e, "Couldn't do that")));
}

export function selectTab(tabId: string) {
  selectTabLocally(tabId);
  BrowserFocus(tabId).catch(() => refreshBrowserTabs());
}

export function closeTab(tabId: string) {
  BrowserClose(tabId).catch((e) => toast.error(errorText(e, "Couldn't close the tab")));
}

export function popOutTab(tabId: string) {
  BrowserPopOut(tabId).catch((e) => toast.error(errorText(e, "Couldn't open a window")));
}

export function dockTab(tabId: string) {
  BrowserDock(tabId).catch(() => {});
}

