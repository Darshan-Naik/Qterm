import { useMemo } from "react";
import { useRootDark } from "@/lib/rootAttrs";
import { useUI } from "@/store/ui";
import { useActiveExtensionTheme } from "./themes";

// The app's colours and fonts as a page can use them: the custom properties
// the app's own styles are written in, read off this window so an extension's
// theme and a built-in one come out alike.
const TOKENS = [
  "background",
  "foreground",
  "card",
  "card-foreground",
  "popover",
  "popover-foreground",
  "primary",
  "primary-foreground",
  "secondary",
  "secondary-foreground",
  "muted",
  "muted-foreground",
  "accent",
  "accent-foreground",
  "destructive",
  "destructive-foreground",
  "border",
  "input",
  "ring",
  "titlebar",
  "rail",
  "panel",
  "sidebar",
  "sidebar-foreground",
  "sidebar-border",
  "sidebar-accent",
  "chat",
  "chat-user",
  "chat-user-foreground",
  "chat-assistant",
  "composer",
  "status-idle",
  "status-running",
  "status-waiting",
  "status-error",
  "status-success",
  "font-sans",
  "font-mono",
  "radius",
];

function readTokens(): Record<string, string> {
  const style = getComputedStyle(document.documentElement);
  const tokens: Record<string, string> = {};
  for (const name of TOKENS) {
    const value = style.getPropertyValue(`--${name}`).trim();
    if (value) tokens[name] = value;
  }
  return tokens;
}

/** Reads the theme for a page; a new function whenever the theme changes. */
export function useFrameTheme(): { scheme: "light" | "dark"; read: () => Record<string, unknown> } {
  const base = useUI((s) => s.theme);
  const extensionTheme = useActiveExtensionTheme();
  const dark = useRootDark();
  return useMemo(() => {
    const scheme = dark ? "dark" : "light";
    return {
      scheme,
      // `mode` is `base` by its older name.
      read: () => ({ id: extensionTheme?.key ?? base, base, mode: base, scheme, dark, tokens: readTokens() }),
    };
  }, [base, extensionTheme, dark]);
}
