import { useEffect, useState, type CSSProperties } from "react";
import { Toaster } from "sonner";
import { useUI } from "@/store/ui";
import type { ThemeMode } from "@/store/types";

const toasterStyle = {
  zoom: "var(--ui-zoom, 1)",
  "--normal-bg": "var(--popover)",
  "--normal-text": "var(--popover-foreground)",
  "--normal-border": "var(--border)",
  "--border-radius": "var(--radius)",
} as CSSProperties;

function resolveSonnerTheme(theme: ThemeMode): "light" | "dark" {
  if (theme === "dark" || theme === "modern-dark") return "dark";
  if (theme === "light") return "light";
  // Match applyTheme: .dark on <html> is the source of truth for system.
  if (typeof document !== "undefined" && document.documentElement.classList.contains("dark")) {
    return "dark";
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/** Sonner toaster that follows uiStore theme (and system `.dark`). */
export function ThemedToaster() {
  const theme = useUI((s) => s.theme);
  const [sonnerTheme, setSonnerTheme] = useState<"light" | "dark">(() =>
    resolveSonnerTheme(theme),
  );

  useEffect(() => {
    const sync = () => setSonnerTheme(resolveSonnerTheme(theme));
    sync();
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, [theme]);

  return (
    <Toaster
      theme={sonnerTheme}
      position="bottom-right"
      style={toasterStyle}
      closeButton
      richColors
      duration={4200}
      gap={10}
      offset={20}
      visibleToasts={5}
      toastOptions={{
        classNames: {
          content: "min-w-0",
          title: "[overflow-wrap:anywhere]",
          description: "max-h-40 overflow-y-auto whitespace-pre-wrap [overflow-wrap:anywhere]",
        },
      }}
    />
  );
}
