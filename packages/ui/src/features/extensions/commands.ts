import { toast } from "sonner";
import { errorMessage } from "@/lib/errorMessage";
import { OpenAppExtensionWindow } from "../../../wailsjs/go/main/App";
import { RunAppExtensionCommand } from "./api";
import { applyIconTheme } from "./iconThemes";
import { openExtensionDialog } from "./overlays";
import { pickExtensionTheme } from "./pickTheme";
import { setOpenExtensionPanel } from "./runtimeStore";
import { showExtensionView } from "./showView";
import { listExtensionThemes } from "./themes";
import type { ExtensionInfo } from "./types";

/** What a command's `open` names ("panel:board"). False when the extension has no such thing. */
function openTarget(ext: ExtensionInfo, open: string): boolean {
  const at = open.indexOf(":");
  const kind = open.slice(0, at);
  const id = open.slice(at + 1);
  const c = ext.contributes ?? {};
  switch (kind) {
    case "sidebar":
      return showExtensionView(ext, id);
    case "panel": {
      const panel = c.panels?.find((p) => p.id === id);
      if (!panel) return false;
      setOpenExtensionPanel({ extensionId: ext.id, panelId: id, title: panel.title, entry: panel.entry });
      return true;
    }
    case "dialog": {
      const dialog = c.dialogs?.find((d) => d.id === id);
      if (!dialog) return false;
      openExtensionDialog({ extensionId: ext.id, dialog, title: dialog.title, params: {} });
      return true;
    }
    case "window":
      if (!c.windows?.some((w) => w.id === id)) return false;
      void OpenAppExtensionWindow(ext.id, id).catch((e) =>
        toast.error("Couldn't open the window", { description: errorMessage(e, "") || undefined }),
      );
      return true;
    case "theme": {
      const theme = listExtensionThemes([ext]).find((t) => t.id === id);
      if (!theme) return false;
      pickExtensionTheme(theme);
      return true;
    }
    case "iconTheme":
      if (!c.iconThemes?.some((t) => t.id === id)) return false;
      applyIconTheme(`${ext.id}:${id}`);
      return true;
    default:
      return false;
  }
}

/**
 * Runs a command of an extension's. One that only opens something is done
 * here; the rest are answered by its background script, handed `args`. Text
 * the script returns is shown.
 */
export async function runExtensionCommand(ext: ExtensionInfo, commandId: string, args?: unknown): Promise<void> {
  const command = ext.contributes?.commands?.find((c) => c.id === commandId);
  if (command?.open && openTarget(ext, command.open.trim())) return;
  const failed = `${ext.name}: ${command?.title ?? commandId}`;
  try {
    const res = await RunAppExtensionCommand(ext.id, commandId, args === undefined ? "" : JSON.stringify(args));
    if (!res?.ok) toast.error(failed, { description: res?.error });
    else if (typeof res.result === "string" && res.result.trim()) toast(res.result.slice(0, 300));
  } catch (e) {
    toast.error(failed, { description: errorMessage(e, "") || undefined });
  }
}
