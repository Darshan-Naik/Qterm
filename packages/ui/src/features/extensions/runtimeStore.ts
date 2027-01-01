import { useSyncExternalStore } from "react";
import type { OpenPanelState } from "./types";
import { closePanelTab, keepPanelTabs, openPanelTab, type PanelTabs } from "./panelTabs";

let panelTabs: PanelTabs = { tabs: [], active: null };
/** A qterm://extension/<id> link waiting for the Extensions page. */
let linkedExtensionId: string | null = null;

const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

function subscribe(onStoreChange: () => void): () => void {
  listeners.add(onStoreChange);
  return () => {
    listeners.delete(onStoreChange);
  };
}

function setPanelTabs(next: PanelTabs) {
  if (next === panelTabs) return;
  panelTabs = next;
  emit();
}

/** Opens a panel as a workspace tab (or brings it to the front); null shows the panes. */
export function setOpenExtensionPanel(next: OpenPanelState) {
  if (next) setPanelTabs(openPanelTab(panelTabs, next));
  else if (panelTabs.active) setPanelTabs({ ...panelTabs, active: null });
}

export function activateExtensionPanel(key: string) {
  if (panelTabs.active !== key) setPanelTabs({ ...panelTabs, active: key });
}

export function closeExtensionPanel(key: string) {
  setPanelTabs(closePanelTab(panelTabs, key));
}

export function keepExtensionPanels(enabled: Set<string>) {
  setPanelTabs(keepPanelTabs(panelTabs, enabled));
}

function getPanelTabs(): PanelTabs {
  return panelTabs;
}

export function useExtensionPanelTabs(): PanelTabs {
  return useSyncExternalStore(subscribe, getPanelTabs, getPanelTabs);
}

export function setLinkedExtension(id: string | null) {
  linkedExtensionId = id;
  emit();
}

function getLinkedExtension(): string | null {
  return linkedExtensionId;
}

export function useLinkedExtension(): string | null {
  return useSyncExternalStore(subscribe, getLinkedExtension, getLinkedExtension);
}
