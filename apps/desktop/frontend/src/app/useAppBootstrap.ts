import { useEffect } from "react";
import { useExtensionRuntime, useExtensionWindowEvents } from "@/features/extensions";
import { startNavHistory } from "@/lib/navHistory";
import { applyTheme, useUI } from "@/store/ui";
import { hydrateWorkspace } from "./hydrateWorkspace";
import { keepTabsForRestart, restoreTabsAfterRestart } from "./restartTabsBridge";
import { splitFocused } from "./splitActions";
import { subscribeAppEvents } from "./subscribeAppEvents";
import { subscribeFileDrop } from "./subscribeFileDrop";
import { subscribeSessionStates } from "./subscribeSessionStates";

/** App shell bootstrap: hydrate store, subscribe to backend events, keep theme in sync. */
export function useAppBootstrap() {
  const theme = useUI((s) => s.theme);
  useExtensionRuntime();
  useExtensionWindowEvents();

  useEffect(() => {
    const onSplit = (e: Event) => {
      const dir = (e as CustomEvent).detail as "horizontal" | "vertical";
      void splitFocused(dir);
    };
    window.addEventListener("qterm:split", onSplit);
    return () => window.removeEventListener("qterm:split", onSplit);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let offNav: (() => void) | undefined;
    void hydrateWorkspace().then(restoreTabsAfterRestart).then(() => {
      if (cancelled) return;
      offNav = startNavHistory();
    });
    const offEvents = subscribeAppEvents();
    const offStates = subscribeSessionStates();
    const offTabs = keepTabsForRestart();
    const offDrop = subscribeFileDrop();
    return () => {
      cancelled = true;
      offNav?.();
      offEvents();
      offStates();
      offTabs();
      offDrop();
    };
  }, []);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);
}
