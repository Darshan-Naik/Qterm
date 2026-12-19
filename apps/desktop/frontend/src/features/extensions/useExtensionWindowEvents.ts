import { useEffect } from "react";
import { isDarkTheme, useUI } from "@/store/ui";
import { DEFAULT_SCOPE } from "@/store/defaults";
import { EmitAppExtensionEvent } from "./api";
import { dispatchToFrames } from "./frames";
import { useAppExtensions } from "./store";

/**
 * The main window's news for extensions: the theme and visibility for
 * background scripts, and which project and session are in front for pages
 * allowed to see the workspace. Mounted once, in the main window.
 */
export function useExtensionWindowEvents() {
  const theme = useUI((s) => s.theme);
  const scope = useUI((s) => s.activeScope);
  const sessionId = useUI((s) => s.focusedSessionId);
  const extensions = useAppExtensions();

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const dark = isDarkTheme(theme);
      void EmitAppExtensionEvent(
        "theme.changed",
        JSON.stringify({ id: theme, base: theme, scheme: dark ? "dark" : "light" }),
      ).catch(() => undefined);
    });
    return () => cancelAnimationFrame(frame);
  }, [theme]);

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
      .filter((e) => e.enabled && (e.granted ?? []).includes("workspace:read"))
      .map((e) => e.id);
    if (ids.length === 0) return;
    dispatchToFrames(ids, "workspace.active", {
      projectId: scope && scope !== DEFAULT_SCOPE ? scope : null,
      sessionId: sessionId || null,
    });
  }, [extensions, scope, sessionId]);
}
