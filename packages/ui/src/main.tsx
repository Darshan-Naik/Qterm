import React from "react";
import { createRoot } from "react-dom/client";
import App from "./app/App";
import { CrashNote } from "./components/CrashNote";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { reportUnsavedWork } from "./app/reportUnsavedWork";
import { SetAppExtensionsPaused } from "./features/extensions/api";
import { getActiveExtensions } from "./features/extensions/store";
import { disableNativeContextMenu } from "./lib/disableNativeContextMenu";
import { followLongPress } from "./lib/longPress";
import { initQueryPersister } from "./queries/persister";
import "./styles/globals.css";

initQueryPersister();
// A terminal measures its cells once, in the font it finds.
void document.fonts.load('13px "JetBrains Mono"');
reportUnsavedWork();

const overlayWin = new URLSearchParams(window.location.search).get("window");
const seeThrough = overlayWin === "prompt" || (overlayWin?.startsWith("bot-") ?? false);
const clearWindow = overlayWin === "extension" && new URLSearchParams(window.location.search).has("transparent");
if (seeThrough || clearWindow) {
  document.documentElement.dataset.transparent = "";
}

disableNativeContextMenu();
followLongPress();

/** Whatever failed to draw may be an extension's doing. */
async function reloadWithoutExtensions() {
  await SetAppExtensionsPaused(true).catch(() => undefined);
  window.location.reload();
}

const container = document.getElementById("root");
createRoot(container!).render(
  <React.StrictMode>
    <ErrorBoundary
      name="The window"
      // A see-through overlay has nowhere to show a note.
      fallback={
        seeThrough
          ? undefined
          : (error, retry) => (
              <div className="relative h-screen w-screen">
                <div className="absolute inset-x-0 top-0 h-[var(--titlebar-height)] titlebar-drag" />
                <CrashNote
                  title="Something went wrong"
                  note="Your agents are still running."
                  error={error}
                  onRetry={retry}
                  onReload={() => window.location.reload()}
                  onReloadWithoutExtensions={getActiveExtensions().length > 0 ? reloadWithoutExtensions : undefined}
                />
              </div>
            )
      }
    >
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);
