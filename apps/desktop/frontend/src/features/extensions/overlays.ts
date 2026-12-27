import { useSyncExternalStore } from "react";
import { ResolveAppExtensionUIAsk } from "./api";
import type { ExtensionDialog } from "./types";

// A dialog or a menu an extension has up over the app: one of each at most.
// The extension is waiting for the answer to each (`requestId`), so whatever
// takes one down answers it.

export type ExtensionMenuItem =
  | { separator: true }
  | {
      separator?: undefined;
      id: string;
      label: string;
      icon?: string;
      detail?: string;
      destructive?: boolean;
      disabled?: boolean;
      checked?: boolean;
    };

export type OpenExtensionMenu = {
  requestId: string;
  extensionId: string;
  items: ExtensionMenuItem[];
  title?: string;
  /** The bar item it hangs off, as `${extensionId}:${itemId}`. */
  anchor?: string;
  /** Or a point in the window: a page's own context menu. */
  at?: { x: number; y: number };
};

export type OpenExtensionDialog = {
  /** None when a command opened it: nobody waits for its result. */
  requestId?: string;
  extensionId: string;
  dialog: ExtensionDialog;
  title: string;
  params: Record<string, unknown>;
};

type Overlays = { dialog: OpenExtensionDialog | null; menu: OpenExtensionMenu | null };

let overlays: Overlays = { dialog: null, menu: null };
const listeners = new Set<() => void>();

function set(patch: Partial<Overlays>) {
  overlays = { ...overlays, ...patch };
  for (const l of listeners) l();
}

export function answerExtension(requestId: string | undefined, value: unknown) {
  if (requestId) void ResolveAppExtensionUIAsk(requestId, JSON.stringify(value ?? null)).catch(() => undefined);
}

export function openExtensionDialog(dialog: OpenExtensionDialog) {
  if (overlays.dialog) answerExtension(overlays.dialog.requestId, null);
  set({ dialog });
}

/** `extensionId` given: only if the dialog up is that extension's. */
export function closeExtensionDialog(result: unknown, extensionId?: string) {
  const open = overlays.dialog;
  if (!open || (extensionId && open.extensionId !== extensionId)) return;
  answerExtension(open.requestId, result);
  set({ dialog: null });
}

export function openExtensionMenu(menu: OpenExtensionMenu) {
  if (overlays.menu) answerExtension(overlays.menu.requestId, null);
  set({ menu });
}

export function closeExtensionMenu(picked: string | null) {
  if (!overlays.menu) return;
  answerExtension(overlays.menu.requestId, picked);
  set({ menu: null });
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

const getOverlays = (): Overlays => overlays;

export function useExtensionOverlays(): Overlays {
  return useSyncExternalStore(subscribe, getOverlays, getOverlays);
}
