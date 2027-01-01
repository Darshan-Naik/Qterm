import { lazy, Suspense, useLayoutEffect } from "react";
import { AnimatePresence, motion } from "motion/react";
import { DelayedLoading } from "@/components/ui/delayed-loading";
import { useTrafficInsetVar } from "@/hooks/useTrafficInset";
import { fade, move } from "@/lib/motion";
import { useUI } from "@/store/ui";
import { AppProviders } from "./AppProviders";
import { followNarrow } from "./followNarrow";
import { SettingsMode } from "./lazyParts";
import { useAppBootstrap } from "./useAppBootstrap";
import { useAppHotkeys } from "./useAppHotkeys";
import { useWarmUp } from "./warmUp";

const Onboarding = lazy(() => import("@/features/onboarding").then((m) => ({ default: m.Onboarding })));
const DictationPill = lazy(() => import("@/features/dictation").then((m) => ({ default: m.DictationPill })));
const WorkspaceLayout = lazy(() => import("./WorkspaceLayout").then((m) => ({ default: m.WorkspaceLayout })));

const LOADING = <DelayedLoading label="Loading…" className="bg-background" />;

/** Main workspace window root, lazy-loaded so overlay windows skip bootstrap and hotkey graphs. */
export function MainApp() {
  const appMode = useUI((s) => s.appMode);
  const uiReady = useUI((s) => s.uiReady);
  useLayoutEffect(followNarrow, []);
  useTrafficInsetVar();
  useAppBootstrap();
  useAppHotkeys();
  useWarmUp(uiReady);

  return (
    <AppProviders>
      {!uiReady ? (
        LOADING
      ) : appMode === "setup" ? (
        <Suspense fallback={LOADING}>
          <Onboarding />
        </Suspense>
      ) : (
        <div className="relative h-full w-full overflow-hidden">
          <div className="h-full w-full" inert={appMode === "settings" || undefined}>
            <Suspense fallback={LOADING}>
              <motion.div className="h-full w-full" initial={fade.initial} animate={fade.animate} transition={move}>
                <WorkspaceLayout />
              </motion.div>
            </Suspense>
          </div>
          <AnimatePresence>
            {appMode === "settings" ? (
              <motion.div key="settings" {...fade} className="absolute inset-0 z-30 flex h-full w-full bg-background">
                <SettingsMode />
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>
      )}
      <Suspense fallback={null}>
        <DictationPill />
      </Suspense>
    </AppProviders>
  );
}
