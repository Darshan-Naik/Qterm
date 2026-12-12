import { useEffect, type ReactNode } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AboutDialog } from "@/features/about";
import { UpdateDialog, UpdateListener } from "@/features/updates";
import { CommandPalette, QuickOpen, ProjectPicker, AgentSessions, SnippetPalette } from "@/features/palette";
import { HandoffTray } from "@/features/handoff";
import { ConnectNudgeListener, HookIntentListener } from "@/features/hooks";
import { ConfirmHost } from "@/lib/confirm";
import { PromptHost } from "@/lib/prompt";
import { useExtensionRuntime } from "@/features/extensions";
import ExtensionAskHost from "@/features/extensions/ExtensionAskHost";
import { ExclusiveMenuDismiss } from "@/hooks/ExclusiveMenuDismiss";
import { useMotionSync } from "@/hooks/useMotionSync";
import { MotionProvider } from "./MotionProvider";
import { applyTheme, isThemeMode, uiStore, useUI } from "@/store/ui";
import { GetConfig } from "../../wailsjs/go/main/App";
import { ThemedToaster } from "./ThemedToaster";

/** Minimal providers for secondary / overlay windows (no global palettes or duplicate listeners). */
export function BaseProviders({ children }: { children: ReactNode }) {
  const theme = useUI((s) => s.theme);
  useMotionSync();
  useExtensionRuntime();

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  useEffect(() => {
    let alive = true;
    void GetConfig()
      .then((cfg) => {
        if (!alive || !cfg) return;
        const mode = (cfg as { theme?: string }).theme;
        if (mode && isThemeMode(mode)) {
          uiStore.set({ theme: mode });
          applyTheme(mode);
        }
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  return (
    <MotionProvider>
      <TooltipProvider delayDuration={500} skipDelayDuration={0}>
        {children}
        <ConfirmHost />
        <PromptHost />
        <ExclusiveMenuDismiss />
        <ThemedToaster />
      </TooltipProvider>
    </MotionProvider>
  );
}

/** Full provider tree mounted only in the primary workspace window. */
export function AppProviders({ children }: { children: ReactNode }) {
  useMotionSync();
  return (
    <MotionProvider>
      <TooltipProvider delayDuration={500} skipDelayDuration={0}>
        {children}
        <CommandPalette />
        <QuickOpen />
        <ProjectPicker />
        <AgentSessions />
        <SnippetPalette />
        <HandoffTray />
        <HookIntentListener />
        <ConnectNudgeListener />
        <AboutDialog />
        <UpdateListener />
        <UpdateDialog />
        <ExtensionAskHost />
        <ConfirmHost />
        <PromptHost />
        <ExclusiveMenuDismiss />
        <ThemedToaster />
      </TooltipProvider>
    </MotionProvider>
  );
}
