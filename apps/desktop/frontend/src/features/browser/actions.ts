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
import { focusAddress } from "./addressFocus";
import { activeTabOf, refreshBrowserTabs, selectTabLocally } from "./tabsStore";
import { uiStore } from "@/store/store";
import type { BrowserTab } from "./types";

// Panel actions shared by the toolbar, the menu, shortcuts and links.

export async function openInBrowserTab(projectId: string, input: string): Promise<BrowserTab | null> {
  try {
    return ((await BrowserOpen(projectId, input, true)) as BrowserTab | null) ?? null;
  } catch (e) {
    toast.error(errorText(e, "Couldn't open that page"));
    return null;
  }
}

/** A tab with nothing in it, ready to type an address. */
export async function openBlankTab(projectId: string): Promise<BrowserTab | null> {
  const tab = await openInBrowserTab(projectId, "about:blank");
  if (tab) focusAddress();
  return tab;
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

/** Move the browser panel's current page into its own window. */
export async function popOutActiveTab(projectId: string) {
  const { BrowserListTabs } = await import("../../../wailsjs/go/main/App");
  const list = ((await BrowserListTabs(projectId)) as BrowserTab[] | null) ?? [];
  const tab = activeTabOf(list);
  if (tab && !tab.poppedOut) popOutTab(tab.id);
  else if (!uiStore.get().browserPanel) toast.message("No page to open in a window");
}

