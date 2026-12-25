import React from "react";
import { createRoot } from "react-dom/client";
import App from "./app/App";
import { CrashNote } from "./components/CrashNote";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { reportUnsavedWork } from "./app/reportUnsavedWork";
import { disableNativeContextMenu } from "./lib/disableNativeContextMenu";
import { initQueryPersister } from "./queries/persister";
import "./styles/globals.css";

initQueryPersister();
reportUnsavedWork();

const overlayWin = new URLSearchParams(window.location.search).get("window");
const seeThrough = overlayWin?.startsWith("bot-") ?? false;
if (seeThrough) {
  document.documentElement.dataset.transparent = "";
}

disableNativeContextMenu();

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
              <div className="h-screen w-screen">
                <CrashNote
                  title="Something went wrong"
                  error={error}
                  onRetry={retry}
                  onReload={() => window.location.reload()}
                />
              </div>
            )
      }
    >
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);
