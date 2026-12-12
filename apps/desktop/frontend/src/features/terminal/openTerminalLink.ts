import { BrowserOpenURL } from "../../../wailsjs/runtime/runtime";
import { activateFileLink } from "./fileLinkProvider";
import { resolveTerminalLink } from "./terminalLink";

/**
 * OSC 8 + regex web-link handler. Wails webviews ignore window.open. A file
 * link opens in the app's viewer; Cmd-click opens it in the default editor.
 */
export function openTerminalLink(event: MouseEvent, uri: string): void {
  event.preventDefault();
  const link = resolveTerminalLink(uri);
  if (!link) return;
  if (link.kind === "file") {
    activateFileLink(event, link.path);
    return;
  }
  BrowserOpenURL(link.href);
}
