import { uiStore } from "@/store/store";
import { confirm } from "@/lib/confirm";
import { setUnsaved } from "@/lib/unsavedWork";

// Unsaved editor text outlives the editor: focusing a session, opening
// another file or going back in history all swap the overlay out, and the
// edits come back when that file is opened again. Only an explicit close asks
// before throwing them away.
const buffers = new Map<string, string>();
let active: { path: string; dirty: boolean } | null = null;

// A file renamed or moved while open is reopened at its new path; its
// buffer follows it there. The editor stashes on unmount, which can land
// just after the move, so a short-lived alias catches that late stash.
const moved = new Map<string, { to: string; at: number }>();
const MOVE_ALIAS_MS = 10_000;

function followMoves(path: string): string {
  const now = Date.now();
  for (const [from, { to, at }] of moved) {
    if (now - at > MOVE_ALIAS_MS) {
      moved.delete(from);
      continue;
    }
    if (path === from) return to;
    if (path.startsWith(`${from}/`)) return to + path.slice(from.length);
  }
  return path;
}

/** Edits here hold off an update's restart until they are saved or dropped. */
function report() {
  setUnsaved("files", buffers.size > 0 || !!active?.dirty);
}

export function stashUnsaved(path: string, text: string) {
  buffers.set(followMoves(path), text);
  report();
}

/** Carry unsaved edits for a file (or everything under a folder) to its new path. */
export function moveUnsaved(from: string, to: string) {
  moved.set(from, { to, at: Date.now() });
  for (const [path, text] of [...buffers]) {
    const next = followMoves(path);
    if (next === path) continue;
    buffers.delete(path);
    buffers.set(next, text);
  }
}

export function takeUnsaved(path: string): string | undefined {
  return buffers.get(path);
}

export function hasUnsaved(path: string): boolean {
  if (active?.path === path && active.dirty) return true;
  return buffers.has(followMoves(path));
}

export function dropUnsaved(path: string) {
  buffers.delete(path);
  buffers.delete(followMoves(path));
  if (active?.path === path) active = null;
  report();
}

/** The editor on screen reports its file and whether it has unsaved edits. */
export function setActiveEditor(next: { path: string; dirty: boolean } | null) {
  active = next;
  report();
}

export async function confirmDiscardUnsaved(absPath: string, dirtyHint?: boolean): Promise<boolean> {
  if (!dirtyHint && !hasUnsaved(absPath)) return true;
  const name = absPath.split("/").pop() || absPath;
  const ok = await confirm({
    title: `Discard unsaved changes to ${name}?`,
    confirmLabel: "Discard",
    destructive: true,
  });
  if (!ok) return false;
  dropUnsaved(absPath);
  return true;
}

/** Close the active editor overlay, asking first when the open file has unsaved edits. */
export async function closeEditorOverlayGuarded(): Promise<boolean> {
  const overlay = uiStore.get().editorOverlay;
  if (overlay?.kind === "file") {
    const { closeFileTab, fileTabId } = await import("./open");
    return closeFileTab(fileTabId(overlay));
  }
  const current = active;
  if (current?.dirty) {
    const ok = await confirmDiscardUnsaved(current.path, true);
    if (!ok) return false;
  }
  uiStore.set({ editorOverlay: null });
  return true;
}
