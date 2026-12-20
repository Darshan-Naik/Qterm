import { lazy, Suspense } from "react";
import { useTrafficInsetVar } from "@/hooks/useTrafficInset";
import { ExtensionStyles } from "@/features/extensions";
import { readWindowKind } from "@/features/panels";
import { useUI } from "@/store/ui";
import { AppProviders, BaseProviders } from "./AppProviders";
import { useAppBootstrap } from "./useAppBootstrap";
import { useAppHotkeys } from "./useAppHotkeys";

// Lazy-load every window root so lightweight overlay windows (bot bubbles,
// bot menus, notes, quick entry) never parse or evaluate the full workspace.
const Onboarding = lazy(() => import("@/features/onboarding").then((m) => ({ default: m.Onboarding })));
const SettingsMode = lazy(() => import("@/features/settings").then((m) => ({ default: m.SettingsMode })));
const QuickEntry = lazy(() => import("@/features/quick-entry").then((m) => ({ default: m.QuickEntry })));
const BotBubble = lazy(() => import("@/features/bot-overlay/BotBubble").then((m) => ({ default: m.BotBubble })));
const BotOverlayNote = lazy(() =>
  import("@/features/bot-overlay/BotOverlayNote").then((m) => ({ default: m.BotOverlayNote })),
);
const BotOverlayChat = lazy(() =>
  import("@/features/bot-overlay/BotOverlayChat").then((m) => ({ default: m.BotOverlayChat })),
);
const BotOverlayMenu = lazy(() =>
  import("@/features/bot-overlay/BotOverlayMenu").then((m) => ({ default: m.BotOverlayMenu })),
);
const BotPicker = lazy(() =>
  import("@/features/bot-overlay/BotPicker").then((m) => ({ default: m.BotPicker })),
);
const NotchOverlay = lazy(() => import("@/features/notch").then((m) => ({ default: m.NotchOverlay })));
const DictationPill = lazy(() => import("@/features/dictation").then((m) => ({ default: m.DictationPill })));
const ExtensionWindowPage = lazy(() =>
  import("@/features/extensions/ExtensionWindowPage").then((m) => ({ default: m.ExtensionWindowPage })),
);
const PanelWindow = lazy(() => import("@/features/panels/PanelWindow").then((m) => ({ default: m.PanelWindow })));
const WorkspaceLayout = lazy(() => import("./WorkspaceLayout").then((m) => ({ default: m.WorkspaceLayout })));

const rawWindowKind =
  typeof window !== "undefined"
    ? new URLSearchParams(window.location.search).get("window")
    : null;
const windowKind = readWindowKind();

export default function App() {
  if (rawWindowKind === "prompt" || windowKind === "prompt") {
    return (
      <BaseProviders>
        <ExtensionStyles scope="quick-entry" />
        <Suspense fallback={null}>
          <QuickEntry />
        </Suspense>
      </BaseProviders>
    );
  }
  if (rawWindowKind === "bot-bubble") {
    return (
      <BaseProviders>
        <ExtensionStyles scope="overlay" />
        <Suspense fallback={null}>
          <BotBubble />
        </Suspense>
      </BaseProviders>
    );
  }
  if (rawWindowKind === "bot-note") {
    return (
      <BaseProviders>
        <Suspense fallback={null}>
          <BotOverlayNote />
        </Suspense>
      </BaseProviders>
    );
  }
  if (rawWindowKind === "bot-chat") {
    return (
      <BaseProviders>
        <ExtensionStyles scope="overlay" />
        <Suspense fallback={null}>
          <BotOverlayChat />
        </Suspense>
      </BaseProviders>
    );
  }
  if (rawWindowKind === "bot-menu") {
    return (
      <BaseProviders>
        <Suspense fallback={null}>
          <BotOverlayMenu />
        </Suspense>
      </BaseProviders>
    );
  }
  if (rawWindowKind === "bot-picker") {
    return (
      <BaseProviders>
        <ExtensionStyles scope="overlay" />
        <Suspense fallback={null}>
          <BotPicker />
        </Suspense>
      </BaseProviders>
    );
  }
  if (rawWindowKind === "notch") {
    return (
      <BaseProviders>
        <Suspense fallback={null}>
          <NotchOverlay />
        </Suspense>
      </BaseProviders>
    );
  }
  if (rawWindowKind === "extension") {
    return (
      <BaseProviders>
        <Suspense fallback={null}>
          <ExtensionWindowPage />
        </Suspense>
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
        <ExtensionStyles scope="panel" />
        <Suspense fallback={null}>
          <PanelWindow kind={windowKind} />
        </Suspense>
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
        <Suspense fallback={<div className="h-full w-full bg-background" />}>
          <Onboarding />
        </Suspense>
      ) : (
        <div className="relative h-full w-full overflow-hidden">
          <div className="h-full w-full" inert={appMode === "settings" || undefined}>
            <Suspense fallback={<div className="h-full w-full bg-background" />}>
              <WorkspaceLayout />
            </Suspense>
          </div>
          {appMode === "settings" ? (
            <div className="absolute inset-0 z-30 flex h-full w-full bg-background">
              <Suspense fallback={<div className="h-full w-full bg-background" />}>
                <SettingsMode />
              </Suspense>
            </div>
          ) : null}
        </div>
      )}
      <Suspense fallback={null}>
        <DictationPill />
      </Suspense>
    </AppProviders>
  );
}
