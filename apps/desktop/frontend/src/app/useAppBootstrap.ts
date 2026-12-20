import { useEffect } from "react";
import { ListAgentCLIs } from "../../wailsjs/go/main/App";
import { useExtensionRuntime, useExtensionWindowEvents } from "@/features/extensions";
import { startAgentActivityReport } from "@/lib/agentActivityReport";
import { useAgentActivity } from "@/hooks/useAgentActivity";
import { startNavHistory } from "@/lib/navHistory";
import { registerListedProviders } from "@/lib/providers";
import { applyTheme, useUI } from "@/store/ui";
import { hydrateWorkspace } from "./hydrateWorkspace";
import { splitFocused } from "./splitActions";
import { subscribeAppEvents } from "./subscribeAppEvents";
import { subscribeFileDrop } from "./subscribeFileDrop";

/** App shell bootstrap: hydrate store, subscribe to backend events, keep theme in sync. */
export function useAppBootstrap() {
  const theme = useUI((s) => s.theme);
  useExtensionRuntime();
  useExtensionWindowEvents();
  useAgentActivity();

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
    // Names and icons for every agent main knows, before any list asks.
    void ListAgentCLIs()
      .then((list) => registerListedProviders(list ?? []))
      .catch(() => undefined);
    void hydrateWorkspace().then(() => {
      if (cancelled) return;
      offNav = startNavHistory();
    });
    const offEvents = subscribeAppEvents();
    const offDrop = subscribeFileDrop();
    const offActivity = startAgentActivityReport();
    return () => {
      cancelled = true;
      offNav?.();
      offEvents();
      offDrop();
      offActivity();
    };
  }, []);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);
}
