import { useLayoutEffect, useState, type CSSProperties } from "react";
import { Toaster, toast, useSonner } from "sonner";
import { useRootDark } from "@/lib/rootAttrs";
import { toastBottom, TOAST_EDGE, TOAST_WIDTH } from "./toastPlace";

const toasterStyle = {
  zoom: "var(--ui-zoom, 1)",
  "--normal-bg": "var(--popover)",
  "--normal-text": "var(--popover-foreground)",
  "--normal-border": "var(--border)",
  "--border-radius": "var(--radius)",
  "--width": `min(${TOAST_WIDTH}px, calc(100vw - 2rem))`,
} as CSSProperties;

/** Toasts at the bottom right, in the light or dark the app is drawn in, and never over a prompt box. */
export function ThemedToaster() {
  const dark = useRootDark();
  const { toasts } = useSonner();
  const [bottom, setBottom] = useState(TOAST_EDGE);
  // Where a prompt box is changes with the tab and what is typed, so it is
  // looked at as toasts come and go, not followed.
  useLayoutEffect(() => {
    if (toasts.length > 0) setBottom(toastBottom());
  }, [toasts.length]);
  // Said once is enough: what fails again in the same words while they are still
  // up is the same news.
  useLayoutEffect(() => {
    const seen = new Set<string>();
    for (const t of [...toasts].reverse()) {
      if (t.type !== "error" || typeof t.title !== "string") continue;
      if (seen.has(t.title)) toast.dismiss(t.id);
      else seen.add(t.title);
    }
  }, [toasts]);
  const offset = { bottom, right: TOAST_EDGE };

  return (
    <Toaster
      theme={dark ? "dark" : "light"}
      position="bottom-right"
      expand
      style={toasterStyle}
      closeButton
      duration={4200}
      gap={10}
      offset={offset}
      mobileOffset={offset}
      visibleToasts={5}
      toastOptions={{
        classNames: {
          content: "min-w-0",
          title: "!text-foreground [overflow-wrap:anywhere]",
          description: "!text-muted-foreground max-h-40 overflow-y-auto whitespace-pre-wrap [overflow-wrap:anywhere]",
          success: "[&_[data-icon]]:text-status-success",
          error: "[&_[data-icon]]:text-status-error",
          warning: "[&_[data-icon]]:text-status-waiting",
        },
      }}
    />
  );
}
