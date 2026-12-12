import { toast } from "sonner";
import { OpenInFinder, OpenInIDE } from "../../../wailsjs/go/main/App";
import { openWebLink } from "@/features/browser/openLink";
import { resolveTerminalLink } from "./terminalLink";

/** OSC 8 + regex web-link handler. Wails webviews ignore window.open. */
export function openTerminalLink(event: MouseEvent, uri: string): void {
  event.preventDefault();
  const link = resolveTerminalLink(uri);
  if (!link) return;
  if (link.kind === "file") {
    void openFileInEditor(link.path);
    return;
  }
  openWebLink(link.href, event);
}

/** Prefer Settings → Default IDE; fall back to the OS default app for that file. */
async function openFileInEditor(path: string): Promise<void> {
  try {
    await OpenInIDE(path);
  } catch {
    try {
      await OpenInFinder(path);
    } catch (e) {
      toast.error(String((e as { message?: string })?.message || e || "Could not open file"));
    }
  }
}
