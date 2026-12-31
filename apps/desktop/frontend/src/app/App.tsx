import { lazy, Suspense } from "react";
import { ExtensionStyles } from "@/features/extensions/ExtensionStyles";
import { readWindowKind } from "@/features/panels/panelParams";
import { BaseProviders } from "./BaseProviders";

// Lazy-load every window root (including MainApp) so lightweight overlay windows
// (bot bubbles, bot menus, notes, quick entry) never parse workspace bootstrap or hotkeys.
const MainApp = lazy(() => import("./MainApp").then((m) => ({ default: m.MainApp })));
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
const ExtensionWindowPage = lazy(() =>
  import("@/features/extensions/ExtensionWindowPage").then((m) => ({ default: m.ExtensionWindowPage })),
);
const PanelWindow = lazy(() => import("@/features/panels/PanelWindow").then((m) => ({ default: m.PanelWindow })));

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
  if (rawWindowKind === "extension") {
    return (
      <BaseProviders>
        <ExtensionStyles scope="panel" />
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
    windowKind === "session" ||
    windowKind === "tab"
  ) {
    return (
      <BaseProviders zoom>
        <ExtensionStyles scope="panel" />
        <Suspense fallback={null}>
          <PanelWindow kind={windowKind} />
        </Suspense>
      </BaseProviders>
    );
  }

  return (
    <Suspense fallback={<div className="h-full w-full bg-background" />}>
      <MainApp />
    </Suspense>
  );
}
