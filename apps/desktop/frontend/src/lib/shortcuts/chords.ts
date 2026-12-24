import { IS_MAC } from "../platform.ts";
import { formatShortcutKey, shortcutLabel } from "../shortcutLabel.ts";
import type { KeyChord } from "./types.ts";

const MODIFIER_KEYS = new Set(["Meta", "Control", "Alt", "Shift", "Hyper", "Super"]);

/** Stable string for equality / conflict checks. */
export function chordId(c: KeyChord): string {
  const parts = [
    c.ctrlOnly ? "ctrlOnly" : c.metaOrCtrl ? "mod" : "",
    c.alt ? "alt" : "",
    c.shift ? "shift" : "",
    c.key.toLowerCase(),
  ];
  if (c.codes?.length) {
    parts.push(...[...c.codes].sort());
  }
  return parts.filter(Boolean).join("+");
}

export function chordsEqual(a: KeyChord[], b: KeyChord[]): boolean {
  if (a.length !== b.length) return false;
  const sa = a.map(chordId).sort().join("|");
  const sb = b.map(chordId).sort().join("|");
  return sa === sb;
}

function eventKey(e: KeyboardEvent): string {
  return e.key.length === 1 ? e.key.toLowerCase() : e.key;
}

/** Two chords one key press could set off, however each was written down. */
export function chordsOverlap(a: KeyChord, b: KeyChord): boolean {
  if (!a.ctrlOnly !== !b.ctrlOnly || !a.metaOrCtrl !== !b.metaOrCtrl) return false;
  if (!a.alt !== !b.alt || !a.shift !== !b.shift) return false;
  return (
    a.key.toLowerCase() === b.key.toLowerCase() || Boolean(a.codes?.some((code) => b.codes?.includes(code)))
  );
}

/**
 * Whether a key press is this chord. On a Mac the app's modifier is ⌘ alone:
 * Ctrl+W, Ctrl+P and the rest are the shell's.
 */
export function eventMatchesChord(e: KeyboardEvent, c: KeyChord, mac: boolean = IS_MAC): boolean {
  const mod = mac ? e.metaKey : e.ctrlKey || e.metaKey;
  const modifiers = c.ctrlOnly
    ? e.ctrlKey && !e.metaKey
    : c.metaOrCtrl
      ? mod && !(mac && e.ctrlKey)
      : // Plain or Alt-only chords (e.g. Alt+Arrow for in-app history).
        !e.metaKey && !e.ctrlKey;
  if (!modifiers || e.altKey !== !!c.alt || e.shiftKey !== !!c.shift) return false;
  if (c.codes?.includes(e.code)) return true;
  return (e.key.length === 1 ? e.key.toLowerCase() : e.key) === c.key || e.key === c.key;
}

/** Keys named by where they are: Shift and Option change the character they type. */
const KEY_BY_CODE: Record<string, string> = {
  Equal: "=",
  NumpadAdd: "=",
  Minus: "-",
  NumpadSubtract: "-",
  Numpad0: "0",
  BracketLeft: "[",
  BracketRight: "]",
  Backslash: "\\",
  Semicolon: ";",
  Quote: "'",
  Comma: ",",
  Period: ".",
  Slash: "/",
  Backquote: "`",
  Space: " ",
};

/** Keys that are the same to the user. */
const SAME_KEY = [
  ["Equal", "NumpadAdd"],
  ["Minus", "NumpadSubtract"],
  ["Digit0", "Numpad0"],
];

function physicalKey(e: KeyboardEvent): string | null {
  const known = KEY_BY_CODE[e.code];
  if (known) return known;
  if (/^Digit\d$/.test(e.code)) return e.code.slice(5);
  // Letters go by what they type, so other layouts keep theirs, until Option
  // turns them into something else.
  if (e.altKey && /^Key[A-Z]$/.test(e.code)) return e.code.slice(3).toLowerCase();
  return null;
}

/**
 * Build a KeyChord from a keydown event. Null for a bare modifier, or for keys
 * that would take typing away: a letter needs ⌘ or Ctrl, other keys at least ⌥.
 * With `anywhere`, a shortcut for the whole system, ⌥ is enough for any key.
 */
export function chordFromEvent(
  e: KeyboardEvent,
  { mac = IS_MAC, anywhere = false }: { mac?: boolean; anywhere?: boolean } = {}
): KeyChord | null {
  if (MODIFIER_KEYS.has(e.key)) return null;
  if (mac && e.metaKey && e.ctrlKey) return null;
  const command = e.metaKey || e.ctrlKey;
  const typesText = e.key.length === 1 || physicalKey(e) !== null;
  if (!command && (!e.altKey || (typesText && !anywhere))) return null;

  const physical = physicalKey(e);
  const key = physical ?? (e.key.length === 1 ? e.key.toLowerCase() : e.key);
  const codes = SAME_KEY.find((group) => group.includes(e.code)) ?? (physical || key.length > 1 ? [e.code] : undefined);
  // Ctrl+Tab is its own family where Ctrl is the app's modifier too.
  const ctrlOnly = e.ctrlKey && !e.metaKey && (mac || e.code === "Tab");

  return {
    key,
    ...(codes ? { codes } : {}),
    ...(ctrlOnly ? { ctrlOnly: true } : command ? { metaOrCtrl: true } : {}),
    ...(e.shiftKey ? { shift: true } : {}),
    ...(e.altKey ? { alt: true } : {}),
  };
}

function displayKey(key: string): string {
  switch (key.toLowerCase()) {
    case "backspace":
      return "backspace";
    case "arrowup":
      return "↑";
    case "arrowdown":
      return "↓";
    case "`":
      return "`";
    case "arrowleft":
      return "←";
    case "arrowright":
      return "→";
    case " ":
      return "Space";
    case "tab":
      return "Tab";
    case ",":
      return ",";
    case "=":
      return "=";
    case "-":
      return "−";
    default:
      return key.length === 1 ? key.toUpperCase() : key;
  }
}

function chordTokens(c: KeyChord): string[] {
  const parts: string[] = [];
  if (c.ctrlOnly) parts.push("ctrl");
  else if (c.metaOrCtrl) parts.push("mod");
  if (c.alt) parts.push("alt");
  if (c.shift) parts.push("shift");
  parts.push(displayKey(c.key));
  return parts;
}

/** Display labels for each key in a chord, in modifier → key order. */
export function chordKeys(c: KeyChord): string[] {
  return chordTokens(c).map(formatShortcutKey);
}

export function formatChord(c: KeyChord): string {
  return shortcutLabel(...chordTokens(c));
}

export function formatChords(chords: KeyChord[]): string {
  return chords.map(formatChord).join(" · ");
}
