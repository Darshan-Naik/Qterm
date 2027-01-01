import { useEffect } from "react";
import { useExtensionsReady } from "@/features/extensions/store";
import { useActiveExtensionTheme } from "@/features/extensions/themes";
import { useRootDark } from "@/lib/rootAttrs";
import { useUI } from "@/store/store";
import { ReportThemes } from "../../../wailsjs/go/main/App";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { saveBootTheme } from "./bootTheme";
import { applyThemeChoice, useThemeChoices } from "./themeChoices";

/** The main window owns the theme: takes the system menu's picks and reports what there is to list. */
export function useThemeReport() {
  const uiReady = useUI((s) => s.uiReady);
  const extensionsReady = useExtensionsReady();
  const { current, extensions } = useThemeChoices();
  const extensionTheme = useActiveExtensionTheme();
  const dark = useRootDark();

  useEffect(() => {
    const off = EventsOn("app:theme", (key?: string) => {
      if (key) applyThemeChoice(key);
    });
    return () => off?.();
  }, []);

  useEffect(() => {
    // Before both are read, the default would pass for the user's choice.
    if (!uiReady || !extensionsReady) return;
    void ReportThemes({ current, extensions: extensions.map(({ key, label }) => ({ key, label })) }).catch(
      () => undefined,
    );
  }, [uiReady, extensionsReady, current, extensions]);

  useEffect(() => {
    if (!uiReady || !extensionsReady) return;
    const frame = requestAnimationFrame(saveBootTheme);
    return () => cancelAnimationFrame(frame);
  }, [uiReady, extensionsReady, current, extensionTheme, dark]);
}
