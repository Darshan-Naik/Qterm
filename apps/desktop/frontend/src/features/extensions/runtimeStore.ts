import { useSyncExternalStore } from "react";
import type { OpenDialogState, OpenPanelState } from "./types";

let openPanel: OpenPanelState = null;
let openDialog: OpenDialogState = null;
let askHandler: ((event: {
  requestId: string;
  action: string;
  params: Record<string, unknown>;
}) => void) | null = null;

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

export function setOpenExtensionPanel(next: OpenPanelState) {
  openPanel = next;
  emit();
}

export function getOpenExtensionPanel(): OpenPanelState {
  return openPanel;
}

export function useOpenExtensionPanel(): OpenPanelState {
  return useSyncExternalStore(subscribe, getOpenExtensionPanel, getOpenExtensionPanel);
}

export function setOpenExtensionDialog(next: OpenDialogState) {
  openDialog = next;
  emit();
}

export function getOpenExtensionDialog(): OpenDialogState {
  return openDialog;
}

export function useOpenExtensionDialog(): OpenDialogState {
  return useSyncExternalStore(subscribe, getOpenExtensionDialog, getOpenExtensionDialog);
}

export function setExtensionAskHandler(
  handler: ((event: {
    requestId: string;
    action: string;
    params: Record<string, unknown>;
  }) => void) | null,
) {
  askHandler = handler;
}

export function handleExtensionAsk(
  requestId: string,
  action: string,
  params: Record<string, unknown>,
) {
  if (askHandler) {
    askHandler({ requestId, action, params });
    return;
  }
  // Fallback so host calls do not hang forever when UI is not mounted.
  if (action === "confirm") {
    void import("./api").then(({ ResolveAppExtensionUIAsk }) => {
      ResolveAppExtensionUIAsk(requestId, JSON.stringify(window.confirm(String(params.message || ""))));
    });
  } else if (action === "prompt") {
    const value = window.prompt(String(params.message || ""), String(params.value || ""));
    void import("./api").then(({ ResolveAppExtensionUIAsk }) => {
      ResolveAppExtensionUIAsk(requestId, JSON.stringify(value));
    });
  } else {
    void import("./api").then(({ ResolveAppExtensionUIAsk }) => {
      ResolveAppExtensionUIAsk(requestId, "null");
    });
  }
}
