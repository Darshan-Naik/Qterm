import { useEffect, useState, type ReactNode } from "react";
import { HintLayer } from "@/components/ui/HintLayer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { UpdateListener } from "@/features/updates";
import { HandoffTray } from "@/features/handoff";
import { MissingAgentPrompt } from "@/features/agent-installs";
import { AgentVersionPrompt } from "@/features/provider-updates/AgentVersionPrompt";
import { McpSignInListener } from "@/features/session-inspector/McpSignInListener";
import { useMcpLogTarget } from "@/features/session-inspector/mcpLogTarget";
import { PluginAutoUpdateListener } from "@/features/plugin-updates";
import { ConnectNudgeListener, HookIntentListener } from "@/features/hooks";
import { UnsavedHost } from "@/lib/askUnsaved";
import { MachineDialogsHost } from "@/features/machines";
import { ConfirmHost } from "@/lib/confirm";
import { PromptHost } from "@/lib/prompt";
import { useUsagesPanelOpen } from "@/features/files/navigation";
import { ExtensionDialogHost } from "@/features/extensions/ExtensionDialogHost";
import { ExtensionMenuHost } from "@/features/extensions/ExtensionMenuHost";
import { ExclusiveMenuDismiss } from "@/hooks/ExclusiveMenuDismiss";
import { useMotionSync } from "@/hooks/useMotionSync";
import { FolderDropOverlay } from "./FolderDropOverlay";
import {
  AboutDialog,
  AgentSessions,
  CommandPalette,
  McpLogDialog,
  ProjectPicker,
  QuickOpen,
  SessionSearch,
  SnippetPalette,
  UsagesPanel,
} from "./lazyParts";
import { MotionProvider } from "./MotionProvider";
import { useUI } from "@/store/ui";
import { ThemedToaster } from "./ThemedToaster";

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
    <>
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
    </>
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
        <MachineDialogsHost />
        <UnsavedHost />
        <PromptHost />
        <ExclusiveMenuDismiss />
        <ThemedToaster />
        <HintLayer />
      </TooltipProvider>
    </MotionProvider>
  );
}
