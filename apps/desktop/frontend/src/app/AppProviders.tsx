import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { UpdateListener } from "@/features/updates";
import { HandoffTray } from "@/features/handoff";
import { MissingAgentPrompt } from "@/features/agent-installs";
import { AgentVersionPrompt } from "@/features/provider-updates/AgentVersionPrompt";
import { McpSignInListener } from "@/features/session-inspector/McpSignInListener";
import { useMcpLogTarget } from "@/features/session-inspector/mcpLogTarget";
import { PluginAutoUpdateListener } from "@/features/plugin-updates";
import { ConnectNudgeListener, HookIntentListener } from "@/features/hooks";
import { ConfirmHost } from "@/lib/confirm";
import { PromptHost } from "@/lib/prompt";
import { useUsagesPanelOpen } from "@/features/files/navigation";
import { useExtensionRuntime } from "@/features/extensions";
import { ExtensionDialogHost } from "@/features/extensions/ExtensionDialogHost";
import { ExtensionMenuHost } from "@/features/extensions/ExtensionMenuHost";
import { markThemeRead, useThemeFollow, useThemeSync } from "@/features/themes";
import { ExclusiveMenuDismiss } from "@/hooks/ExclusiveMenuDismiss";
import { useMotionSync } from "@/hooks/useMotionSync";
import { FolderDropOverlay } from "./FolderDropOverlay";
import { MotionProvider } from "./MotionProvider";
import { isThemeMode, uiStore, useUI } from "@/store/ui";
import { GetConfig } from "../../wailsjs/go/main/App";
import { ThemedToaster } from "./ThemedToaster";

// On-demand palettes and dialogs: skip mounting & bundling them into the critical startup path.
const CommandPalette = lazy(() =>
  import("@/features/palette/CommandPalette").then((m) => ({ default: m.CommandPalette })),
);
const QuickOpen = lazy(() =>
  import("@/features/palette/QuickOpen").then((m) => ({ default: m.QuickOpen })),
);
const ProjectPicker = lazy(() =>
  import("@/features/palette/ProjectPicker").then((m) => ({ default: m.ProjectPicker })),
);
const AgentSessions = lazy(() =>
  import("@/features/palette/AgentSessions").then((m) => ({ default: m.AgentSessions })),
);
const SessionSearch = lazy(() =>
  import("@/features/palette/SessionSearch").then((m) => ({ default: m.SessionSearch })),
);
const SnippetPalette = lazy(() =>
  import("@/features/palette/SnippetPalette").then((m) => ({ default: m.SnippetPalette })),
);
const UsagesPanel = lazy(() =>
  import("@/features/files/navigation/UsagesPanel").then((m) => ({ default: m.UsagesPanel })),
);
const McpLogDialog = lazy(() =>
  import("@/features/session-inspector/McpLogDialog").then((m) => ({ default: m.McpLogDialog })),
);
const AboutDialog = lazy(() =>
  import("@/features/about/AboutDialog").then((m) => ({ default: m.AboutDialog })),
);

function MountOnFirstOpen({ open, children }: { open: boolean; children: ReactNode }) {
  const [mounted, setMounted] = useState(open);
  useEffect(() => {
    if (open) setMounted(true);
  }, [open]);
  return mounted ? <>{children}</> : null;
}

function LazyGlobalModals() {
  const paletteOpen = useUI((s) => s.paletteOpen);
  const quickOpen = useUI((s) => s.quickOpen);
  const projectPickerOpen = useUI((s) => s.projectPickerOpen);
  const agentSessionsOpen = useUI((s) => s.agentSessionsOpen);
  const sessionSearchOpen = useUI((s) => s.sessionSearchOpen);
  const snippetsOpen = useUI((s) => s.snippetsOpen);
  const aboutOpen = useUI((s) => s.aboutOpen);
  const usagesOpen = useUsagesPanelOpen();
  const mcpLogOpen = useMcpLogTarget() !== null;

  return (
    <Suspense fallback={null}>
      <MountOnFirstOpen open={paletteOpen}>
        <CommandPalette />
      </MountOnFirstOpen>
      <MountOnFirstOpen open={quickOpen}>
        <QuickOpen />
      </MountOnFirstOpen>
      <MountOnFirstOpen open={projectPickerOpen}>
        <ProjectPicker />
      </MountOnFirstOpen>
      <MountOnFirstOpen open={agentSessionsOpen}>
        <AgentSessions />
      </MountOnFirstOpen>
      <MountOnFirstOpen open={sessionSearchOpen}>
        <SessionSearch />
      </MountOnFirstOpen>
      <MountOnFirstOpen open={snippetsOpen}>
        <SnippetPalette />
      </MountOnFirstOpen>
      <MountOnFirstOpen open={usagesOpen}>
        <UsagesPanel />
      </MountOnFirstOpen>
      <MountOnFirstOpen open={mcpLogOpen}>
        <McpLogDialog />
      </MountOnFirstOpen>
      <MountOnFirstOpen open={aboutOpen}>
        <AboutDialog />
      </MountOnFirstOpen>
    </Suspense>
  );
}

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
        <LazyGlobalModals />
        <HandoffTray />
        <HookIntentListener />
        <ConnectNudgeListener />
        <UpdateListener />
        <MissingAgentPrompt />
        <FolderDropOverlay />
        <AgentVersionPrompt />
        <McpSignInListener />
        <PluginAutoUpdateListener />
        <ExtensionDialogHost />
        <ExtensionMenuHost />
        <ConfirmHost />
        <PromptHost />
        <ExclusiveMenuDismiss />
        <ThemedToaster />
      </TooltipProvider>
    </MotionProvider>
  );
}
