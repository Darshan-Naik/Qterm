import { useTrafficInsetVar } from "@/hooks/useTrafficInset";
import { Onboarding } from "@/features/onboarding";
import { SettingsMode } from "@/features/settings";
import { QuickEntry } from "@/features/quick-entry";
import { BotBubble, BotOverlayChat } from "@/features/bot-overlay";
import { DictationPill } from "@/features/dictation";
import { useUI } from "@/store/ui";
import { AppProviders } from "./AppProviders";
import { useAppBootstrap } from "./useAppBootstrap";
import { useAppHotkeys } from "./useAppHotkeys";
import { WorkspaceLayout } from "./WorkspaceLayout";

const windowKind =
  typeof window !== "undefined"
    ? new URLSearchParams(window.location.search).get("window")
    : null;

export default function App() {
  if (windowKind === "prompt") {
    return (
      <AppProviders>
        <QuickEntry />
      </AppProviders>
    );
  }
  if (windowKind === "bot-bubble") {
    return (
      <AppProviders>
        <BotBubble />
      </AppProviders>
    );
  }
  if (windowKind === "bot-chat") {
    return (
      <AppProviders>
        <BotOverlayChat />
      </AppProviders>
    );
  }

  return <MainApp />;
}

function MainApp() {
  const appMode = useUI((s) => s.appMode);
  const uiReady = useUI((s) => s.uiReady);
  useTrafficInsetVar();
  useAppBootstrap();
  useAppHotkeys();

  return (
    <AppProviders>
      {!uiReady ? (
        <div className="h-full w-full bg-background" />
      ) : appMode === "setup" ? (
        <Onboarding />
      ) : appMode === "settings" ? (
        <SettingsMode />
      ) : (
        <WorkspaceLayout />
      )}
      <DictationPill />
    </AppProviders>
  );
}
