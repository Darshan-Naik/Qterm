import { useTrafficInsetVar } from "@/hooks/useTrafficInset";
import { Onboarding } from "@/features/onboarding";
import { SettingsMode } from "@/features/settings";
import { QuickEntry } from "@/features/quick-entry";
import { BotBubble, BotOverlayChat, BotOverlayNote } from "@/features/bot-overlay";
import { DictationPill } from "@/features/dictation";
import { ExtensionWindowPage } from "@/features/extensions";
import { PanelWindow, readWindowKind } from "@/features/panels";
import { useUI } from "@/store/ui";
import { AppProviders, BaseProviders } from "./AppProviders";
import { useAppBootstrap } from "./useAppBootstrap";
import { useAppHotkeys } from "./useAppHotkeys";
import { WorkspaceLayout } from "./WorkspaceLayout";

const rawWindowKind =
  typeof window !== "undefined"
    ? new URLSearchParams(window.location.search).get("window")
    : null;
const windowKind = readWindowKind();

export default function App() {
  if (rawWindowKind === "prompt" || windowKind === "prompt") {
    return (
      <BaseProviders>
        <QuickEntry />
      </BaseProviders>
    );
  }
  if (rawWindowKind === "bot-bubble") {
    return (
      <BaseProviders>
        <BotBubble />
      </BaseProviders>
    );
  }
  if (rawWindowKind === "bot-note") {
    return (
      <BaseProviders>
        <BotOverlayNote />
      </BaseProviders>
    );
  }
  if (rawWindowKind === "bot-chat") {
    return (
      <BaseProviders>
        <BotOverlayChat />
      </BaseProviders>
    );
  }
  if (rawWindowKind === "extension") {
    return (
      <BaseProviders>
        <ExtensionWindowPage />
      </BaseProviders>
    );
  }

  if (
    windowKind === "review" ||
    windowKind === "diff" ||
    windowKind === "browser" ||
    windowKind === "session"
  ) {
    return (
      <BaseProviders>
        <PanelWindow kind={windowKind} />
      </BaseProviders>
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
      ) : (
        <div className="relative h-full w-full overflow-hidden">
          <div className="h-full w-full" inert={appMode === "settings" || undefined}>
            <WorkspaceLayout />
          </div>
          {appMode === "settings" ? (
            <div className="absolute inset-0 z-30 flex h-full w-full bg-background">
              <SettingsMode />
            </div>
          ) : null}
        </div>
      )}
      <DictationPill />
    </AppProviders>
  );
}
