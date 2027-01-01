import { DEFAULT_BINDINGS, SHORTCUT_META, metaFor } from "./defaults.ts";
import { chordsOverlap, eventMatchesChord, formatChords } from "./chords.ts";
import type { KeyChord, KeybindingOverrides, ShortcutId } from "./types.ts";

/** Effective bindings = defaults with user overrides applied. Cached per overrides ref. */
let cachedOverrides: KeybindingOverrides | undefined;
let cachedBindings: Record<ShortcutId, KeyChord[]> | undefined;
let cachedAllRequireMod = true;

function chordRequiresModifier(c: KeyChord): boolean {
  return Boolean(c.metaOrCtrl || c.ctrlOnly || c.alt);
}

export function resolveBindings(overrides: KeybindingOverrides = {}): Record<ShortcutId, KeyChord[]> {
  if (overrides === cachedOverrides && cachedBindings) return cachedBindings;
  const out = { ...DEFAULT_BINDINGS };
  const chosen: KeyChord[] = [];
  for (const id of Object.keys(overrides) as ShortcutId[]) {
    const chords = overrides[id];
    if (!chords?.length) continue;
    out[id] = chords;
    chosen.push(...chords);
  }
  // A key the user gave to a command stays its own when a later version makes
  // it another's default.
  if (chosen.length > 0) {
    for (const { id } of SHORTCUT_META) {
      if (overrides[id]?.length || !out[id].some((c) => chosen.some((own) => chordsOverlap(c, own)))) continue;
      out[id] = out[id].filter((c) => !chosen.some((own) => chordsOverlap(c, own)));
    }
  }
  let allRequireMod = true;
  for (let i = 0; i < SHORTCUT_META.length; i++) {
    const chords = out[SHORTCUT_META[i].id];
    for (let j = 0; j < chords.length; j++) {
      if (!chordRequiresModifier(chords[j])) {
        allRequireMod = false;
        break;
      }
    }
    if (!allRequireMod) break;
  }
  cachedOverrides = overrides;
  cachedBindings = out;
  cachedAllRequireMod = allRequireMod;
  return out;
}

export function effectiveChords(id: ShortcutId, overrides: KeybindingOverrides = {}): KeyChord[] {
  return resolveBindings(overrides)[id];
}

export function isCustomized(id: ShortcutId, overrides: KeybindingOverrides = {}): boolean {
  return Boolean(overrides[id]?.length);
}

export function shortcutLabelFor(id: ShortcutId, overrides: KeybindingOverrides = {}): string {
  return formatChords(effectiveChords(id, overrides));
}

/** Find which shortcut (if any) matches this key event. */
export function matchShortcut(
  e: KeyboardEvent,
  overrides: KeybindingOverrides = {}
): ShortcutId | null {
  const bindings = resolveBindings(overrides);
  if (cachedAllRequireMod && !e.metaKey && !e.ctrlKey && !e.altKey) {
    return null;
  }
  for (let i = 0; i < SHORTCUT_META.length; i++) {
    const id = SHORTCUT_META[i].id;
    const chords = bindings[id];
    for (let j = 0; j < chords.length; j++) {
      if (eventMatchesChord(e, chords[j])) return id;
    }
  }
  return null;
}

/** Whether any effective binding matches (for xterm gate). */
export function isBoundShortcut(e: KeyboardEvent, overrides: KeybindingOverrides = {}): boolean {
  return matchShortcut(e, overrides) !== null;
}

/** Another command already using this chord (excluding `exceptId`). */
export function findConflict(
  chord: KeyChord,
  overrides: KeybindingOverrides,
  exceptId?: ShortcutId
): ShortcutId | null {
  const bindings = resolveBindings(overrides);
  for (const meta of SHORTCUT_META) {
    if (meta.id === exceptId) continue;
    if (bindings[meta.id].some((c) => chordsOverlap(c, chord))) return meta.id;
  }
  return null;
}

export function conflictLabel(id: ShortcutId): string {
  return metaFor(id).label;
}
