import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { NotchOverlay } from "@/features/notch";
import "./styles/globals.css";
import "./features/notch/notch.css";

// The notch's own page, so its windows never load the app. It is always dark,
// like the camera housing it grows out of, whatever the app's theme.

const displayId = Number(new URLSearchParams(window.location.search).get("display"));

document.addEventListener("contextmenu", (e) => e.preventDefault());

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary name="The notch">
      <NotchOverlay displayId={displayId} />
    </ErrorBoundary>
  </StrictMode>
);
