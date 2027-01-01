import { useSyncExternalStore } from "react";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { ListAppExtensions } from "./api";
import { resyncActiveExtensionTheme, setThemeAssetBase, syncContributedFonts } from "./themes";
import type { BarItemRuntime, ExtensionInfo } from "./types";

type Off = (() => void) | undefined;

let extensions: ExtensionInfo[] = [];
let active: ExtensionInfo[] = [];
let assetUrl = "";
let assetToken = "";
let ready = false;
let refreshing: Promise<void> | null = null;
let changedMeanwhile = false;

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

export function patchBarRuntime(key: string, patch: BarItemRuntime) {
  barRuntime = { ...barRuntime, [key]: { ...barRuntime[key], ...patch } };
  emitUi();
}

/** Closes an extension's open popover: `${extensionId}:${itemId}`, or `:*` for any of its. */
export function signalClosePopover(key: string) {
  closePopoverKey = key;
  closePopoverSeq += 1;
  emitUi();
}

function bindEvents() {
  if (eventsBound) return;
  eventsBound = true;
  offs = [
    on("appext:changed", () => {
      void refreshExtensions();
    }),
  ];
}

/** Every installed extension, on or off: for the page that manages them. */
export function getExtensions(): ExtensionInfo[] {
  return extensions;
}

/** The ones that are on. Nothing while they are all held off. */
export function getActiveExtensions(): ExtensionInfo[] {
  return active;
}

export function findActiveExtension(id: string): ExtensionInfo | null {
  return active.find((e) => e.id === id) ?? null;
}

/** Every extension is held off, whichever are on. */
export function areExtensionsPaused(): boolean {
  return extensions.some((e) => e.paused);
}

let assetBaseSnap: { url: string; token: string } = { url: assetUrl, token: assetToken };

export function getAssetBase(): { url: string; token: string } {
  if (assetBaseSnap.url !== assetUrl || assetBaseSnap.token !== assetToken) {
    assetBaseSnap = { url: assetUrl, token: assetToken };
  }
  return assetBaseSnap;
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

async function readExtensions(): Promise<void> {
  do {
    changedMeanwhile = false;
    try {
      const list = await ListAppExtensions();
      extensions = Array.isArray(list) ? list : [];
    } catch {
      extensions = [];
    }
    // News that came while this was read may not be in it.
  } while (changedMeanwhile);
  active = extensions.filter((e) => e.enabled && !e.paused);
  ready = true;
  syncContributedFonts(active);
  resyncActiveExtensionTheme(active);
  emit();
}

export function refreshExtensions(): Promise<void> {
  if (refreshing) changedMeanwhile = true;
  refreshing ??= readExtensions().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

export function setAssetBase(url: string, token: string) {
  assetUrl = String(url || "").replace(/\/$/, "");
  assetToken = String(token || "");
  setThemeAssetBase(assetUrl, assetToken);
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

/** The extensions that are on; what they add to the app is drawn from this. */
export function useActiveExtensions(): ExtensionInfo[] {
  return useSyncExternalStore(subscribeExtensions, getActiveExtensions, getActiveExtensions);
}

export function useAssetBase(): { url: string; token: string } {
  return useSyncExternalStore(subscribeExtensions, getAssetBase, getAssetBase);
}

export function useExtensionsReady(): boolean {
  return useSyncExternalStore(subscribeExtensions, isExtensionsReady, isExtensionsReady);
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
