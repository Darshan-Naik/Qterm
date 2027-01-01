import { openWebLink } from "@/features/browser/openLink";
import { uiStore } from "@/store/ui";
import { HandleDeepLink } from "../../../wailsjs/go/main/App";
import { activateFileLink } from "./fileLinkProvider";
import { resolveTerminalLink } from "./terminalLink";

/**
 * OSC 8 + regex web-link handler. Wails webviews ignore window.open. A file
 * link opens in the app's viewer; Cmd-click opens it in the default editor.
 */
export function openTerminalLink(event: MouseEvent, uri: string, sessionId: string): void {
  event.preventDefault();
  const link = resolveTerminalLink(uri);
  if (!link) return;
  if (link.kind === "file") return activateFileLink(event, link.path);
  if (link.kind === "session") return void HandleDeepLink(link.href);
  openWebLink(link.href, event, uiStore.get().sessions.find((s) => s.id === sessionId)?.cwd);
}
