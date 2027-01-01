import { useEffect } from "react";
import { useRootDark } from "@/lib/rootAttrs";
import { workingSessionId } from "@/lib/workingSession";
import { useUI } from "@/store/ui";
import { DEFAULT_SCOPE } from "@/store/defaults";
import { AppExtensionsWindowReady } from "../../../wailsjs/go/main/App";
import { EmitAppExtensionEvent } from "./api";
import { dispatchToFrames } from "./frames";
import { useActiveExtensions, useExtensionsReady } from "./store";
import { useActiveExtensionThemeKey } from "./themes";
import { followExtensionRequests } from "./uiRequests";

/**
 * The main window's news for extensions: the theme and visibility for
 * background scripts, and which project and session are in front for pages
 * allowed to see the workspace. Mounted once, in the main window.
 */
export function useExtensionWindowEvents() {
  const theme = useUI((s) => s.theme);
  const extensionTheme = useActiveExtensionThemeKey();
  const dark = useRootDark();
  const scope = useUI((s) => s.activeScope);
  const sessionId = useUI(workingSessionId);
  const extensions = useActiveExtensions();
  const uiReady = useUI((s) => s.uiReady);
  const extensionsReady = useExtensionsReady();

  useEffect(followExtensionRequests, []);

  // Drawn, and listening: the app holds extensions off next time if a launch
  // never gets this far, and says again what they last said of their items.
  useEffect(() => {
    if (uiReady && extensionsReady) void AppExtensionsWindowReady().catch(() => undefined);
  }, [uiReady, extensionsReady]);

  useEffect(() => {
    // One event for a change that moves both the theme and its scheme.
    const frame = requestAnimationFrame(() => {
      void EmitAppExtensionEvent(
        "theme.changed",
        JSON.stringify({ id: extensionTheme ?? theme, base: theme, scheme: dark ? "dark" : "light" }),
      ).catch(() => undefined);
    });
    return () => cancelAnimationFrame(frame);
  }, [theme, extensionTheme, dark]);

  useEffect(() => {
    const report = () =>
      void EmitAppExtensionEvent(
        "window.visibility",
        JSON.stringify({ visible: document.visibilityState === "visible" }),
      ).catch(() => undefined);
    document.addEventListener("visibilitychange", report);
    return () => document.removeEventListener("visibilitychange", report);
  }, []);

  useEffect(() => {
    const ids = extensions
      .filter((e) => (e.granted ?? []).includes("workspace:read"))
      .map((e) => e.id);
    if (ids.length === 0) return;
    dispatchToFrames(ids, "workspace.active", {
      projectId: scope && scope !== DEFAULT_SCOPE ? scope : null,
      sessionId: sessionId || null,
    });
  }, [extensions, scope, sessionId]);
}
