import { useSyncExternalStore } from "react";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { ListAppExtensions } from "./api";
import type { AppExtUiEvent, BarItemRuntime, ExtensionInfo } from "./types";

type Off = (() => void) | undefined;

let extensions: ExtensionInfo[] = [];
let assetUrl = "";
let assetToken = "";
let ready = false;
let refreshing: Promise<void> | null = null;

const listeners = new Set<() => void>();
const uiListeners = new Set<() => void>();

/** key: `${extensionId}:${itemId}` */
let barRuntime: Record<string, BarItemRuntime> = {};
let closePopoverKey: string | null = null;
let closePopoverSeq = 0;

let eventsBound = false;
let offs: Off[] = [];

function emit() {
  for (const l of listeners) l();
}

function emitUi() {
  for (const l of uiListeners) l();
}

function on(event: string, handler: (...args: unknown[]) => void): Off {
  return (EventsOn as (e: string, h: (...a: unknown[]) => void) => Off)(event, handler);
}

function extensionIdOf(payload: AppExtUiEvent): string {
  return String(payload.extensionId || payload.extensionID || "").trim();
}

function applyUiEvent(raw: unknown) {
  const payload = (raw || {}) as AppExtUiEvent;
  const extId = extensionIdOf(payload);
  const action = String(payload.action || "").trim();
  const params = (payload.params || {}) as Record<string, unknown>;
  const item = String(params.item ?? payload.item ?? "").trim();
  if (!extId || !action) return;

  const key = `${extId}:${item || "*"}`;

  if (action === "setLabel" || action === "ui.setLabel") {
    const text = String(params.text ?? payload.text ?? "");
    const tone = params.tone != null ? String(params.tone) : payload.tone;
    barRuntime = {
      ...barRuntime,
      [key]: { ...barRuntime[key], label: text, ...(tone != null ? { tone } : {}) },
    };
    emitUi();
    return;
  }

  if (action === "setVisible" || action === "ui.setVisible") {
    const visible = Boolean(params.visible ?? payload.visible);
    barRuntime = {
      ...barRuntime,
      [key]: { ...barRuntime[key], visible },
    };
    emitUi();
    return;
  }

  if (action === "closePopover" || action === "ui.closePopover") {
    closePopoverKey = item ? `${extId}:${item}` : `${extId}:*`;
    closePopoverSeq += 1;
    emitUi();
  }
}

function bindEvents() {
  if (eventsBound) return;
  eventsBound = true;
  offs = [
    on("appext:changed", () => {
      void refreshExtensions();
    }),
    on("appext:ui", (raw) => {
      applyUiEvent(raw);
    }),
  ];
}

export function getExtensions(): ExtensionInfo[] {
  return extensions;
}

export function getAssetBase(): { url: string; token: string } {
  return { url: assetUrl, token: assetToken };
}

export function isExtensionsReady(): boolean {
  return ready;
}

export function getBarRuntime(): Record<string, BarItemRuntime> {
  return barRuntime;
}

let closeSignalSnap: { key: string | null; seq: number } = {
  key: closePopoverKey,
  seq: closePopoverSeq,
};

export function getClosePopoverSignal(): { key: string | null; seq: number } {
  // useSyncExternalStore requires a stable snapshot object; allocate only on change.
  if (closeSignalSnap.key !== closePopoverKey || closeSignalSnap.seq !== closePopoverSeq) {
    closeSignalSnap = { key: closePopoverKey, seq: closePopoverSeq };
  }
  return closeSignalSnap;
}

export async function refreshExtensions(): Promise<void> {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    try {
      const list = await ListAppExtensions();
      extensions = Array.isArray(list) ? list : [];
      ready = true;
      emit();
    } catch {
      extensions = [];
      ready = true;
      emit();
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

export function setAssetBase(url: string, token: string) {
  assetUrl = String(url || "").replace(/\/$/, "");
  assetToken = String(token || "");
  emit();
}

export function subscribeExtensions(onStoreChange: () => void): () => void {
  listeners.add(onStoreChange);
  bindEvents();
  return () => {
    listeners.delete(onStoreChange);
  };
}

export function subscribeExtensionUi(onStoreChange: () => void): () => void {
  uiListeners.add(onStoreChange);
  bindEvents();
  return () => {
    uiListeners.delete(onStoreChange);
  };
}

export function useAppExtensions(): ExtensionInfo[] {
  return useSyncExternalStore(subscribeExtensions, getExtensions, getExtensions);
}

export function useBarRuntime(): Record<string, BarItemRuntime> {
  return useSyncExternalStore(subscribeExtensionUi, getBarRuntime, getBarRuntime);
}

export function useClosePopoverSignal(): { key: string | null; seq: number } {
  return useSyncExternalStore(subscribeExtensionUi, getClosePopoverSignal, getClosePopoverSignal);
}

/** Tear down event listeners (tests / hot reload). */
export function disposeExtensionStore() {
  for (const off of offs) {
    if (typeof off === "function") off();
  }
  offs = [];
  eventsBound = false;
}
