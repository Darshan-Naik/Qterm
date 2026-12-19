import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { openSettings, uiStore } from "@/store/ui";
import { ListAppExtensions } from "./api";
import { handleExtensionAsk, setOpenExtensionDialog, setOpenExtensionPanel } from "./runtimeStore";
import {
  applyExtensionTheme,
  findExtensionTheme,
  resyncActiveExtensionTheme,
  setThemeAssetBase,
  syncContributedFonts,
} from "./themes";
import type { AppExtUiEvent, BarItemRuntime, BarLabelSegment, ExtensionInfo, ExtensionTone } from "./types";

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

/** Older names map onto the four tones the bar draws. */
export function toneOf(value: unknown): ExtensionTone | undefined {
  switch (value) {
    case "warning":
    case "warn":
      return "warning";
    case "error":
    case "critical":
      return "error";
    case "success":
    case "ok":
      return "success";
    case "running":
      return "running";
    default:
      return undefined;
  }
}

function segmentsOf(value: unknown): BarLabelSegment[] {
  if (!Array.isArray(value)) return [];
  const out: BarLabelSegment[] = [];
  for (const raw of value) {
    const seg = (raw || {}) as { text?: unknown; tone?: unknown };
    const text = typeof seg.text === "string" ? seg.text : "";
    if (text) out.push({ text, tone: toneOf(seg.tone) });
  }
  return out;
}

function badgeOf(params: Record<string, unknown>): string {
  const raw = params.badge ?? params.text ?? params.count;
  if (raw == null || raw === "" || raw === 0 || raw === false) return "";
  return String(raw).slice(0, 4);
}

function patchRuntime(key: string, patch: BarItemRuntime) {
  barRuntime = { ...barRuntime, [key]: { ...barRuntime[key], ...patch } };
  emitUi();
}

function applyUiEvent(raw: unknown) {
  const payload = (raw || {}) as AppExtUiEvent;
  const extId = extensionIdOf(payload);
  const action = String(payload.action || "").trim();
  const params = (payload.params || {}) as Record<string, unknown>;
  const item = String(params.item ?? payload.item ?? "").trim();
  const requestId = String(payload.requestId || params.requestId || "").trim();

  if (requestId && (action === "confirm" || action === "prompt" || action === "showMenu")) {
    handleExtensionAsk(requestId, action, params);
    return;
  }

  if (!extId || !action) return;

  const key = `${extId}:${item || "*"}`;
  const ext = extensions.find((e) => e.id === extId);

  if (action === "setLabel" || action === "ui.setLabel") {
    const segments = segmentsOf(params.segments);
    patchRuntime(key, {
      label: String(params.text ?? payload.text ?? ""),
      tone: toneOf(params.tone ?? payload.tone),
      segments: segments.length > 0 ? segments : undefined,
    });
    return;
  }

  if (action === "setVisible" || action === "ui.setVisible") {
    patchRuntime(key, { visible: (params.visible ?? payload.visible) !== false });
    return;
  }

  if (action === "setBadge" || action === "ui.setBadge") {
    patchRuntime(key, { badge: badgeOf(params) });
    return;
  }

  if (action === "closePopover" || action === "ui.closePopover") {
    closePopoverKey = item ? `${extId}:${item}` : `${extId}:*`;
    closePopoverSeq += 1;
    emitUi();
    return;
  }

  if (action === "openPanel" || action === "ui.openPanel") {
    const panelId = String(params.panel || "").trim();
    const panel = ext?.contributes?.panels?.find((p) => p.id === panelId);
    if (panel) {
      setOpenExtensionPanel({
        extensionId: extId,
        panelId,
        title: panel.title,
        entry: panel.entry,
      });
    }
    return;
  }

  if (action === "openDialog" || action === "ui.openDialog") {
    const dialogId = String(params.dialog || "").trim();
    const dialog = ext?.contributes?.dialogs?.find((d) => d.id === dialogId);
    if (dialog) {
      setOpenExtensionDialog({
        extensionId: extId,
        dialogId,
        title: dialog.title,
        entry: dialog.entry,
        width: dialog.width,
        height: dialog.height,
      });
    }
    return;
  }

  if (action === "closeDialog" || action === "ui.closeDialog") {
    setOpenExtensionDialog(null);
    return;
  }

  if (action === "setTheme" || action === "ui.setTheme") {
    const themeId = String(params.theme || "").trim();
    applyExtensionTheme(findExtensionTheme(extensions, themeId));
    return;
  }

  if (action === "openSettings" || action === "ui.openSettings") {
    const page = String(params.page || "extensions");
    openSettings(page as "extensions");
    return;
  }

  if (action === "showSidebar" || action === "setSidebar" || action === "ui.showSidebar" || action === "ui.setSidebar") {
    const view = String(params.view || "").trim();
    const slot = ext?.contributes?.sidebar?.find((v) => v.id === view);
    if (!slot) return;
    const visible = action.endsWith("setSidebar") ? params.visible !== false : true;
    patchRuntime(`${extId}:${view}`, { visible });
    if (!visible) return;
    if (slot.side === "left") {
      uiStore.set({ sidebarOpen: true });
      window.dispatchEvent(new CustomEvent("qterm:show-extension-left", { detail: `${extId}:${view}` }));
    } else if ((slot.placement || "tab") === "tab") {
      uiStore.set({ sidebarView: `ext:${extId}:${view}` });
    }
    return;
  }

  if (action === "insertInComposer" || action === "ui.insertInComposer") {
    const text = String(params.text || "");
    if (text) {
      window.dispatchEvent(new CustomEvent("qterm:insert-composer", { detail: text }));
    }
    return;
  }

  if (action === "openFile" || action === "ui.openFile") {
    const path = String(params.path || "");
    if (path) {
      const projectId = String(params.projectId || "") || null;
      void import("@/features/files/open").then((m) => m.openFileViewer({ projectId, path }));
    }
    return;
  }

  if (action === "revealTerminal" || action === "ui.revealTerminal") {
    const sessionId = String(params.sessionId || "").trim();
    if (sessionId) void import("@/lib/sessions").then((m) => m.focusSession(sessionId));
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
    on("appext:toast", (raw) => {
      const t = (raw || {}) as { extensionId?: string; message?: string; description?: string; tone?: string };
      const message = String(t.message || "").trim();
      if (!message) return;
      const name = extensions.find((e) => e.id === t.extensionId)?.name;
      const opts = { description: t.description || name || undefined };
      if (t.tone === "error") toast.error(message, opts);
      else if (t.tone === "success") toast.success(message, opts);
      else toast(message, opts);
    }),
  ];
}

export function getExtensions(): ExtensionInfo[] {
  return extensions;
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

export async function refreshExtensions(): Promise<void> {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    try {
      const list = await ListAppExtensions();
      extensions = Array.isArray(list) ? list : [];
      ready = true;
      syncContributedFonts(extensions);
      resyncActiveExtensionTheme(extensions);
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
