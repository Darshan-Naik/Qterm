import { conflictLabel, findConflict } from "../../../lib/shortcuts/bindings.ts";
import { chordKeys, chordsOverlap } from "../../../lib/shortcuts/chords.ts";
import type { KeyChord, KeybindingOverrides, ShortcutId } from "../../../lib/shortcuts/types.ts";
import { FIXED_GROUPS, GROUP_ROWS } from "./fixedShortcuts.ts";

/** What answers to some keys already. */
export type Taken = {
  label: string;
  /** What taking the keys comes to. */
  words: string;
  /** Another command, which gives them up. */
  shortcut?: ShortcutId;
};

type Holder = { label: string; chord: KeyChord };

export type ShortcutHolders = {
  keybindings: KeybindingOverrides;
  /** Those that work from any app. */
  system: Holder[];
  snippets: Holder[];
  /** Commands of extensions. */
  extensions: Holder[];
};

const joined = (keys: string[]) => keys.join(" ").toLowerCase();

/** Who has `chord` besides the command it is being given to; null when it is free. */
export function takenBy(chord: KeyChord, self: ShortcutId, holders: ShortcutHolders): Taken | null {
  const other = findConflict(chord, holders.keybindings, self);
  if (other) return { label: conflictLabel(other), words: "It is left without these keys.", shortcut: other };

  const held = (list: Holder[], words: string): Taken | undefined => {
    const holder = list.find((h) => chordsOverlap(h.chord, chord));
    return holder && { label: holder.label, words };
  };
  const found =
    held(holders.system, "That one works from any app, so it takes the keys first.") ??
    held(holders.snippets, "These keys no longer reach it.") ??
    held(holders.extensions, "These keys no longer reach it.");
  if (found) return found;

  // Keys the editor, the terminal and the lists handle themselves are only kept as they are shown.
  const keys = joined(chordKeys(chord));
  const fixed = [...Object.entries(GROUP_ROWS).map(([title, rows]) => ({ title, rows })), ...FIXED_GROUPS];
  for (const { title, rows } of fixed) {
    const row = rows.find((r) => joined(r.keys) === keys || (r.altKeys && joined(r.altKeys) === keys));
    if (row) return { label: row.label, words: `${title}: this one would take the keys there too.` };
  }
  return null;
}
