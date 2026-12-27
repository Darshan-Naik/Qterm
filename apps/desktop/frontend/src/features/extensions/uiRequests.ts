import { toast } from "sonner";
import { NAV } from "@/features/settings/nav";
import { closeToolsSidebar, isToolsSidebarOpen, openToolsSidebar } from "@/features/sidebar/toolsToggle";
import { confirm } from "@/lib/confirm";
import { prompt } from "@/lib/prompt";
import { persistUIPrefs, openSettings, uiStore } from "@/store/ui";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { badgeOf, segmentsOf, toneOf } from "./barLabels";
import {
  answerExtension,
  closeExtensionDialog,
  openExtensionDialog,
  openExtensionMenu,
  type ExtensionMenuItem,
} from "./overlays";
import { pickExtensionTheme } from "./pickTheme";
import { setOpenExtensionPanel } from "./runtimeStore";
import { showExtensionView } from "./showView";
import { findActiveExtension, patchBarRuntime, signalClosePopover } from "./store";
import { listExtensionThemes } from "./themes";
import type { AppExtUiEvent, ExtensionInfo } from "./types";

// What extensions ask of the main window (ui.* in the host API). It alone is
// sent these, so a question is put to the user once.

type Params = Record<string, unknown>;

const text = (value: unknown): string => (typeof value === "string" ? value : "");
const object = (value: unknown): Params =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Params) : {};

/** What the user answers: a confirm, a prompt, a menu, a dialog. */
function ask(ext: ExtensionInfo, requestId: string, action: string, params: Params) {
  const description = [text(params.description), text(params.asker)].filter(Boolean).join("\n");
  switch (action) {
    case "confirm":
      void confirm({
        title: text(params.title),
        description,
        confirmLabel: text(params.confirmLabel) || undefined,
        cancelLabel: text(params.cancelLabel) || undefined,
        destructive: params.destructive === true,
      }).then((ok) => answerExtension(requestId, ok));
      return;
    case "prompt":
      void prompt({
        title: text(params.title),
        description,
        placeholder: text(params.placeholder) || undefined,
        defaultValue: text(params.value) || undefined,
        confirmLabel: text(params.confirmLabel) || undefined,
      }).then((value) => answerExtension(requestId, value));
      return;
    case "showMenu":
      openExtensionMenu({
        requestId,
        extensionId: ext.id,
        items: (Array.isArray(params.items) ? params.items : []) as ExtensionMenuItem[],
        title: text(params.title) || undefined,
        anchor: text(params.item) ? `${ext.id}:${text(params.item)}` : undefined,
        at:
          typeof params.x === "number" && typeof params.y === "number" ? { x: params.x, y: params.y } : undefined,
      });
      return;
    case "openDialog": {
      const dialog = ext.contributes?.dialogs?.find((d) => d.id === text(params.dialog));
      if (dialog) {
        openExtensionDialog({
          requestId,
          extensionId: ext.id,
          dialog,
          title: text(params.title) || dialog.title,
          params: object(params.params),
        });
        return;
      }
    }
  }
  answerExtension(requestId, null);
}

function setSidebar(side: string, open: unknown) {
  const { sidebarOpen, sidebarView } = uiStore.get();
  const isOpen = side === "left" ? sidebarOpen : isToolsSidebarOpen(sidebarView);
  const next = typeof open === "boolean" ? open : !isOpen;
  if (next === isOpen) return;
  if (side === "left") {
    uiStore.set({ sidebarOpen: next });
    void persistUIPrefs();
  } else if (next) openToolsSidebar();
  else closeToolsSidebar();
}

/** What it says of its bar items; it may come before the extension is listed. */
function noteItem(extensionId: string, action: string, params: Params): boolean {
  const key = `${extensionId}:${text(params.item)}`;
  switch (action) {
    case "setLabel": {
      const segments = segmentsOf(params.segments);
      patchBarRuntime(key, {
        label: text(params.text),
        tone: toneOf(params.tone),
        segments: segments.length > 0 ? segments : undefined,
      });
      return true;
    }
    case "setBadge":
      patchBarRuntime(key, { badge: badgeOf(params) });
      return true;
    case "setVisible":
      patchBarRuntime(key, { visible: params.visible !== false });
      return true;
    default:
      return false;
  }
}

function apply(ext: ExtensionInfo, action: string, params: Params) {
  switch (action) {
    case "closePopover":
      signalClosePopover(`${ext.id}:${text(params.item) || "*"}`);
      return;
    case "openPanel": {
      const panel = ext.contributes?.panels?.find((p) => p.id === text(params.panel));
      if (!panel) return;
      setOpenExtensionPanel({
        extensionId: ext.id,
        panelId: panel.id,
        title: text(params.title) || panel.title,
        entry: panel.entry,
        params: params.params === undefined ? undefined : object(params.params),
      });
      return;
    }
    case "closeDialog":
      closeExtensionDialog(params.result ?? null, ext.id);
      return;
    case "setTheme": {
      const theme = listExtensionThemes([ext]).find((t) => t.id === text(params.theme));
      if (theme) pickExtensionTheme(theme);
      return;
    }
    case "openSettings":
      openSettings(NAV.find((n) => n.id === text(params.page))?.id ?? "extensions");
      return;
    case "showSidebar":
      showExtensionView(ext, text(params.view));
      return;
    case "setSidebar":
      if (!text(params.view)) setSidebar(text(params.side), params.open);
      else if (params.visible === false) patchBarRuntime(`${ext.id}:${text(params.view)}`, { visible: false });
      else showExtensionView(ext, text(params.view));
      return;
    case "insertInComposer": {
      const sessionId = text(params.sessionId) || uiStore.get().focusedSessionId;
      // The chat that takes it says so by cancelling the event.
      const taken = !window.dispatchEvent(
        new CustomEvent("qterm:chat-insert", { detail: { sessionId, text: text(params.text) }, cancelable: true }),
      );
      if (!taken) toast.error("No conversation is open to put that in.");
      return;
    }
    case "openFile": {
      const projectId = text(params.projectId) || null;
      const line = typeof params.line === "number" ? params.line : undefined;
      void import("@/features/files/open").then((m) =>
        m.openFileViewer({ projectId, path: text(params.path), revealLine: line, revealToken: line && Date.now() }),
      );
      return;
    }
    case "revealTerminal":
      void import("@/lib/sessions").then((m) => m.focusSession(text(params.sessionId)));
  }
}

function onRequest(raw: unknown) {
  const event = object(raw) as AppExtUiEvent;
  const extensionId = text(event.extensionId);
  const requestId = text(event.requestId);
  const params = object(event.params);
  if (noteItem(extensionId, text(event.action), params)) return;
  const ext = findActiveExtension(extensionId);
  if (!ext) {
    // One that has gone gets no answer of its own.
    answerExtension(requestId, null);
    return;
  }
  if (requestId) ask(ext, requestId, text(event.action), params);
  else apply(ext, text(event.action), params);
}

function onToast(raw: unknown) {
  const t = object(raw);
  const message = text(t.message).trim();
  if (!message) return;
  const name = findActiveExtension(text(t.extensionId))?.name;
  const opts = { description: text(t.description) || name || undefined };
  if (t.tone === "error") toast.error(message, opts);
  else if (t.tone === "success") toast.success(message, opts);
  else toast(message, opts);
}

/** Takes extensions' requests in this window; the main one, once. */
export function followExtensionRequests(): () => void {
  const offs = [EventsOn("appext:ui", onRequest), EventsOn("appext:toast", onToast)];
  return () => {
    for (const off of offs) off?.();
  };
}
