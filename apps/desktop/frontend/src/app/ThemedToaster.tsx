import type { CSSProperties } from "react";
import { Toaster } from "sonner";
import { useRootDark } from "@/lib/rootAttrs";

const toasterStyle = {
  zoom: "var(--ui-zoom, 1)",
  "--normal-bg": "var(--popover)",
  "--normal-text": "var(--popover-foreground)",
  "--normal-border": "var(--border)",
  "--border-radius": "var(--radius)",
} as CSSProperties;

/** Sonner toaster in the light or dark the app is drawn in. */
export function ThemedToaster() {
  const dark = useRootDark();

  return (
    <Toaster
      theme={dark ? "dark" : "light"}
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
