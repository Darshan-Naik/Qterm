import { useTrafficInsetVar } from "@/hooks/useTrafficInset";
import { Onboarding } from "@/features/onboarding";
import { SettingsMode } from "@/features/settings";
import { QuickEntry } from "@/features/quick-entry";
import { PanelWindow, readWindowKind } from "@/features/panels";
import { useUI } from "@/store/ui";
import { AppProviders } from "./AppProviders";
import { useAppBootstrap } from "./useAppBootstrap";
import { useAppHotkeys } from "./useAppHotkeys";
import { WorkspaceLayout } from "./WorkspaceLayout";

const windowKind = readWindowKind();

export default function App() {
  if (windowKind === "prompt") {
    return (
      <AppProviders>
        <QuickEntry />
      </AppProviders>
    );
  }

  if (
    windowKind === "review" ||
    windowKind === "diff" ||
    windowKind === "browser" ||
    windowKind === "session"
  ) {
    return (
      <AppProviders>
        <PanelWindow kind={windowKind} />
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
    </AppProviders>
  );
}
