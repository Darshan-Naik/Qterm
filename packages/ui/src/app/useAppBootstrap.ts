import { useEffect } from "react";
import { useExtensionRuntime, useExtensionWindowEvents } from "@/features/extensions";
import { startNavHistory } from "@/lib/navHistory";
import { followMachines } from "@/lib/machines";
import { followAppQuestions } from "@/lib/appQuestions";
import { useThemeReport, useThemeSync } from "@/features/themes";
import { followSettings } from "./followSettings";
import { hydrateWorkspace } from "./hydrateWorkspace";
import { keepTabsForRestart, restoreTabsAfterRestart } from "./restartTabsBridge";
import { splitFocused } from "./splitActions";
import { subscribeAppEvents } from "./subscribeAppEvents";
import { subscribeFileDrop } from "./subscribeFileDrop";
import { subscribeSessionStates } from "./subscribeSessionStates";

/** App shell bootstrap: hydrate store, subscribe to backend events, keep theme in sync. */
export function useAppBootstrap() {
  useThemeSync();
  useThemeReport();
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
      // After the sidebar has its own, which these are added to.
      followMachines();
      if (cancelled) return;
      offNav = startNavHistory();
    });
    const offEvents = subscribeAppEvents();
    const offStates = subscribeSessionStates();
    const offTabs = keepTabsForRestart();
    const offDrop = subscribeFileDrop();
    const offQuestions = followAppQuestions();
    const offSettings = followSettings();
    return () => {
      cancelled = true;
      offNav?.();
      offEvents();
      offStates();
      offTabs();
      offDrop();
      offQuestions();
      offSettings();
    };
  }, []);

}
