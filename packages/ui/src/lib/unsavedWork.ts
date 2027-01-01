import type { UnsavedAction, UnsavedFile } from "./unsavedFiles.ts";

// What in this window has been typed but not saved or sent: the one place that
// knows. The app hears of every change: it holds off restarting into an update
// by itself while there is any, and asks about the files before it quits
// (app_unsaved.go). Pure, so the modules that keep drafts stay testable.

/** Text that belongs somewhere on disk, so there is something to do about it. */
export type UnsavedText = UnsavedFile & {
  /** Resolves to true when nothing is left unsaved. */
  apply: (action: UnsavedAction) => Promise<boolean>;
  /** Brings it into view, for a save that didn't go through. */
  reveal?: () => void;
};

export type UnsavedReport = (held: boolean, files: UnsavedFile[]) => void;

const held = new Set<string>();
const texts = new Map<string, UnsavedText>();
const listeners = new Set<() => void>();
let tell: UnsavedReport | null = null;
let told = "";

const fileOf = ({ key, path }: UnsavedText): UnsavedFile => ({ key, path });

function report() {
  const files = [...texts.values()].map(fileOf);
  const holds = held.size > 0 || files.length > 0;
  const said = JSON.stringify([holds, files]);
  if (said === told) return;
  told = said;
  tell?.(holds, files);
  for (const fn of listeners) fn();
}

/** A draft: held, with nothing to save it to. */
export function setUnsaved(key: string, unsaved: boolean): void {
  if (unsaved) held.add(key);
  else held.delete(key);
  report();
}

export function setUnsavedText(text: UnsavedText): void {
  texts.set(text.key, text);
  report();
}

export function clearUnsavedText(key: string): void {
  if (texts.delete(key)) report();
}

export const isUnsaved = (key: string): boolean => texts.has(key);

export const unsavedAmong = (keys: readonly string[]): UnsavedFile[] =>
  keys.flatMap((key) => {
    const text = texts.get(key);
    return text ? [fileOf(text)] : [];
  });

/**
 * Saves or drops them, and returns the ones still unsaved. The first of those is
 * brought into view: its editor says what is in the way.
 */
export async function applyUnsaved(keys: readonly string[], action: UnsavedAction): Promise<string[]> {
  const done = await Promise.all(keys.map((key) => texts.get(key)?.apply(action) ?? true));
  const left = keys.filter((_, i) => !done[i]);
  if (action === "save" && left.length > 0) texts.get(left[0])?.reveal?.();
  return left;
}

export function subscribeUnsaved(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** `fn` hears what this window holds, now and on every change. */
export function onUnsavedWork(fn: UnsavedReport | null): void {
  tell = fn;
  if (held.size > 0 || texts.size > 0) fn?.(true, [...texts.values()].map(fileOf));
}
