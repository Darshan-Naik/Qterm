import { lazy, Suspense } from "react";
import { useTrafficInsetVar } from "@/hooks/useTrafficInset";
import { useUI } from "@/store/ui";
import { AppProviders } from "./AppProviders";
import { useAppBootstrap } from "./useAppBootstrap";
import { useAppHotkeys } from "./useAppHotkeys";
import { useWarmUp } from "./warmUp";

const Onboarding = lazy(() => import("@/features/onboarding").then((m) => ({ default: m.Onboarding })));
const SettingsMode = lazy(() => import("@/features/settings").then((m) => ({ default: m.SettingsMode })));
const DictationPill = lazy(() => import("@/features/dictation").then((m) => ({ default: m.DictationPill })));
const WorkspaceLayout = lazy(() => import("./WorkspaceLayout").then((m) => ({ default: m.WorkspaceLayout })));

/** Main workspace window root, lazy-loaded so overlay windows skip bootstrap and hotkey graphs. */
export function MainApp() {
  const appMode = useUI((s) => s.appMode);
  const uiReady = useUI((s) => s.uiReady);
  useTrafficInsetVar();
  useAppBootstrap();
  useAppHotkeys();
  useWarmUp(uiReady);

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
