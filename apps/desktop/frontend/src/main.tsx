import React from "react";
import { createRoot } from "react-dom/client";
import App from "./app/App";
import { reportUnsavedWork } from "./app/reportUnsavedWork";
import { disableNativeContextMenu } from "./lib/disableNativeContextMenu";
import { initQueryPersister } from "./queries/persister";
import "./styles/globals.css";

initQueryPersister();
reportUnsavedWork();

const overlayWin = new URLSearchParams(window.location.search).get("window");
if (
  overlayWin === "bot-bubble" ||
  overlayWin === "bot-note" ||
  overlayWin === "bot-chat" ||
  overlayWin === "bot-menu" ||
  overlayWin === "bot-picker"
) {
  document.documentElement.dataset.transparent = "";
}

disableNativeContextMenu();

const container = document.getElementById("root");
createRoot(container!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
