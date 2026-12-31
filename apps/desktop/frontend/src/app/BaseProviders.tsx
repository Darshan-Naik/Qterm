import { useEffect, type ReactNode } from "react";
import { HintLayer } from "@/components/ui/HintLayer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useExtensionRuntime } from "@/features/extensions";
import { markThemeRead, useThemeFollow, useThemeSync } from "@/features/themes";
import { ExclusiveMenuDismiss } from "@/hooks/ExclusiveMenuDismiss";
import { useMotionSync } from "@/hooks/useMotionSync";
import { UnsavedHost } from "@/lib/askUnsaved";
import { ConfirmHost } from "@/lib/confirm";
import { PromptHost } from "@/lib/prompt";
import { isThemeMode, uiStore } from "@/store/ui";
import { GetConfig } from "../../wailsjs/go/main/App";
import { MotionProvider } from "./MotionProvider";
import { ThemedToaster } from "./ThemedToaster";

/** Minimal providers for secondary / overlay windows (no global palettes or duplicate listeners). */
export function BaseProviders({ children }: { children: ReactNode }) {
  useMotionSync();
  useThemeSync();
  useThemeFollow();
  useExtensionRuntime();

  useEffect(() => {
    let alive = true;
    void GetConfig()
      .then((cfg) => {
        if (!alive || !cfg) return;
        const mode = (cfg as { theme?: string }).theme;
        if (mode && isThemeMode(mode)) {
          uiStore.set({ theme: mode });
        }
      })
      .catch(() => undefined)
      .finally(markThemeRead);
    return () => {
      alive = false;
    };
  }, []);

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
