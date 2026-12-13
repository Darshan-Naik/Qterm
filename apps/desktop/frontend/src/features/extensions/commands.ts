import { toast } from "sonner";
import { openToolsSidebar } from "@/features/sidebar/toolsToggle";
import { RunAppExtensionCommand } from "./api";
import { setOpenExtensionDialog, setOpenExtensionPanel } from "./runtimeStore";
import { applyExtensionTheme } from "./themes";
import type { ExtensionCommand, ExtensionInfo } from "./types";

/**
 * Execute an extension-contributed command: handles declarative `open:` targets
 * (`sidebar:`, `panel:`, `dialog:`, `theme:`) or forwards to the extension's
 * background worker via `RunAppExtensionCommand`.
 */
export async function executeExtensionCommand(ext: ExtensionInfo, cmd: ExtensionCommand): Promise<void> {
  const open = cmd.open?.trim();
  if (open) {
    const colon = open.indexOf(":");
    const kind = colon > 0 ? open.slice(0, colon) : "";
    const target = colon > 0 ? open.slice(colon + 1) : "";
    if (kind === "sidebar" && target) {
      openToolsSidebar(`ext:${ext.id}:${target}`);
      return;
    }
    if (kind === "panel" && target) {
      const panel = ext.contributes?.panels?.find((p) => p.id === target);
      if (panel) {
        setOpenExtensionPanel({
          extensionId: ext.id,
          panelId: panel.id,
          title: panel.title,
          entry: panel.entry,
        });
        return;
      }
    }
    if (kind === "dialog" && target) {
      const dialog = ext.contributes?.dialogs?.find((d) => d.id === target);
      if (dialog) {
        setOpenExtensionDialog({
          extensionId: ext.id,
          dialogId: dialog.id,
          title: dialog.title,
          entry: dialog.entry,
          width: dialog.width,
          height: dialog.height,
        });
        return;
      }
    }
    if (kind === "theme" && target) {
      const theme = ext.contributes?.themes?.find((t) => t.id === target);
      if (theme) {
        applyExtensionTheme({ ...theme, extensionId: ext.id, key: `${ext.id}:${theme.id}` });
        return;
      }
    }
  }

  const res = await RunAppExtensionCommand(ext.id, cmd.id, "");
  if (res && res.ok === false && res.error) {
    toast.error(res.error);
    return;
  }

  // If the extension contributes a single title-bar popover (e.g. script runner),
  // nudge it open when its command runs.
  const titleItems = ext.contributes?.titleBar || [];
  if (titleItems.length === 1 && titleItems[0].entry) {
    window.dispatchEvent(
      new CustomEvent("qterm:open-extension-chip", { detail: `${ext.id}:${titleItems[0].id}` }),
    );
  }
}
