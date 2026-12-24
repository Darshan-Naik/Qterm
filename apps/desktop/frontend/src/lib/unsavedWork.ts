// What in this window has been typed but not saved or sent. The app holds off
// restarting into an update by itself while there is any; it only needs to know
// whether, not what. Pure, so the modules that keep drafts stay testable.

const held = new Set<string>();
let tell: ((held: boolean) => void) | null = null;

export function setUnsaved(key: string, unsaved: boolean): void {
  const before = held.size > 0;
  if (unsaved) held.add(key);
  else held.delete(key);
  const now = held.size > 0;
  if (now !== before) tell?.(now);
}

/** `fn` hears when this window starts and stops holding anything. */
export function onUnsavedWork(fn: ((held: boolean) => void) | null): void {
  tell = fn;
  if (held.size > 0) fn?.(true);
}
