import type { KeyChord } from "../../lib/shortcuts/types.ts";

// Extension commands' keybindings ("Mod+Alt+9"), bound after the app's own:
// an extension cannot take a shortcut the app already uses.

const NAMED: Record<string, string> = {
  enter: "Enter",
  return: "Enter",
  tab: "Tab",
  space: " ",
  esc: "Escape",
  escape: "Escape",
  backspace: "Backspace",
  delete: "Delete",
  up: "ArrowUp",
  down: "ArrowDown",
  left: "ArrowLeft",
  right: "ArrowRight",
  arrowup: "ArrowUp",
  arrowdown: "ArrowDown",
  arrowleft: "ArrowLeft",
  arrowright: "ArrowRight",
  home: "Home",
  end: "End",
  pageup: "PageUp",
  pagedown: "PageDown",
};

/** The physical key, so Alt and Shift (which change e.key on a Mac) still match. */
function codesFor(key: string): string[] | undefined {
  if (/^[a-z]$/.test(key)) return [`Key${key.toUpperCase()}`];
  if (/^[0-9]$/.test(key)) return [`Digit${key}`];
  return undefined;
}

/** Parses "Mod+Shift+K"; null when it isn't one key with modifiers. */
export function parseKeybinding(raw: string): KeyChord | null {
  const parts = raw
    .split("+")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return null;
  const chord: KeyChord = { key: "" };
  for (const [i, part] of parts.entries()) {
    const low = part.toLowerCase();
    const last = i === parts.length - 1;
    if (!last) {
      if (["mod", "cmd", "command", "meta", "cmdorctrl", "super"].includes(low)) chord.metaOrCtrl = true;
      else if (low === "ctrl" || low === "control") chord.ctrlOnly = true;
      else if (low === "shift") chord.shift = true;
      else if (low === "alt" || low === "opt" || low === "option") chord.alt = true;
      else return null;
      continue;
    }
    const key = part.length === 1 ? low : NAMED[low] ?? (/^f([1-9]|1[0-9])$/.test(low) ? low.toUpperCase() : "");
    if (!key) return null;
    chord.key = key;
    const codes = codesFor(key);
    if (codes) chord.codes = codes;
  }
  // A bare key would steal typing.
  if (!chord.metaOrCtrl && !chord.ctrlOnly && !chord.alt && !/^F\d+$/.test(chord.key)) return null;
  return chord;
}

export type BoundCommand<T> = { chord: KeyChord; target: T };

/**
 * The commands that get their keys: parsed, not taken by the app, and the
 * first to ask for a chord keeps it.
 */
export function bindCommandKeys<T>(
  wanted: Array<{ keybinding?: string; target: T }>,
  appChords: KeyChord[],
  chordId: (c: KeyChord) => string
): BoundCommand<T>[] {
  const taken = new Set(appChords.map((c) => chordId({ ...c, codes: undefined })));
  const out: BoundCommand<T>[] = [];
  for (const w of wanted) {
    const chord = w.keybinding ? parseKeybinding(w.keybinding) : null;
    if (!chord) continue;
    const id = chordId({ ...chord, codes: undefined });
    if (taken.has(id)) continue;
    taken.add(id);
    out.push({ chord, target: w.target });
  }
  return out;
}
