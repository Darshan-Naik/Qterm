import { IS_MAC } from "./platform.ts";

/** Single-key glyph/label for keycaps and compact shortcut strings. */
export function formatShortcutKey(key: string): string {
  switch (key.toLowerCase()) {
    case "mod":
    case "meta":
    case "cmd":
      return IS_MAC ? "⌘" : "Ctrl";
    case "ctrl":
      return IS_MAC ? "⌃" : "Ctrl";
    case "alt":
    case "opt":
      return IS_MAC ? "⌥" : "Alt";
    case "shift":
      return IS_MAC ? "⇧" : "Shift";
    case "backspace":
    case "delete":
      return "⌫";
    case "enter":
      return "⏎";
    default:
      return key.length === 1 ? key.toUpperCase() : key;
  }
}

/** Display strings for menu shortcut hints (Mac-first app). */
export function shortcutLabel(...keys: string[]): string {
  return keys.map(formatShortcutKey).join(IS_MAC ? "" : "+");
}
