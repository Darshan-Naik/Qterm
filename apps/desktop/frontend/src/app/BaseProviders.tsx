import { useEffect, type ReactNode } from "react";
import { HintLayer } from "@/components/ui/HintLayer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { readLinkSetting } from "@/features/browser/openLink";
import { useExtensionRuntime } from "@/features/extensions";
import { markThemeRead, useThemeFollow, useThemeSync } from "@/features/themes";
import { ExclusiveMenuDismiss } from "@/hooks/ExclusiveMenuDismiss";
import { useMotionSync } from "@/hooks/useMotionSync";
import { UnsavedHost } from "@/lib/askUnsaved";
import { ConfirmHost } from "@/lib/confirm";
import { PromptHost } from "@/lib/prompt";
import { followSettingsLive, notifySettingsRefreshes } from "@/lib/settingsLive";
import { applyUiZoom, isThemeMode, settingsFrom, UI_ZOOM_DEFAULT, uiStore } from "@/store/ui";
import { GetConfig } from "../../wailsjs/go/main/App";
import { EventsOn } from "../../wailsjs/runtime/runtime";
import { MotionProvider } from "./MotionProvider";
import { ThemedToaster } from "./ThemedToaster";

/** Minimal providers for secondary / overlay windows (no global palettes or duplicate listeners). */
export function BaseProviders({ children, zoom = false }: { children: ReactNode; zoom?: boolean }) {
  useMotionSync();
  useThemeSync();
  useThemeFollow();
  useExtensionRuntime();

  useEffect(() => {
    let alive = true;
    const apply = (cfg: Awaited<ReturnType<typeof GetConfig>> | null | undefined) => {
      if (!alive || !cfg) return;
      const mode = (cfg as { theme?: string }).theme;
      uiStore.set({
        ...settingsFrom(cfg),
        ...(zoom ? { uiZoom: applyUiZoom(typeof cfg.uiZoom === "number" ? cfg.uiZoom : UI_ZOOM_DEFAULT) } : {}),
        ...(mode && isThemeMode(mode) ? { theme: mode } : {}),
      });
    };
    void GetConfig()
      .then(apply)
      .catch(() => undefined)
      .finally(markThemeRead);
    const follower = followSettingsLive({
      read: () => GetConfig(),
      apply: (cfg) => {
        apply(cfg);
        readLinkSetting();
        notifySettingsRefreshes();
      },
    });
    const off = EventsOn("settings:changed", () => follower.notifyChanged());
    return () => {
      alive = false;
      follower.dispose();
      off?.();
    };
  }, [zoom]);

  return (
    <MotionProvider>
      <TooltipProvider delayDuration={500} skipDelayDuration={0}>
        {children}
        <ConfirmHost />
        <UnsavedHost />
        <PromptHost />
        <ExclusiveMenuDismiss />
        <ThemedToaster />
        <HintLayer />
      </TooltipProvider>
    </MotionProvider>
  );
}
