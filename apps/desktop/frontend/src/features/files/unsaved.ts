import { uiStore } from "@/store/store";
import { confirm } from "@/lib/confirm";

// Unsaved editor text outlives the editor: focusing a session, opening
// another file or going back in history all swap the overlay out, and the
// edits come back when that file is opened again. Only an explicit close asks
// before throwing them away.
const buffers = new Map<string, string>();
let active: { path: string; dirty: boolean } | null = null;

export function stashUnsaved(path: string, text: string) {
  buffers.set(path, text);
}

export function takeUnsaved(path: string): string | undefined {
  return buffers.get(path);
}

export function dropUnsaved(path: string) {
  buffers.delete(path);
}

/** The editor on screen reports its file and whether it has unsaved edits. */
export function setActiveEditor(next: { path: string; dirty: boolean } | null) {
  active = next;
}

/** Close the editor overlay, asking first when the open file has unsaved edits. */
export async function closeEditorOverlayGuarded(): Promise<boolean> {
  const current = active;
  if (current?.dirty) {
    const name = current.path.split("/").pop() || current.path;
    const ok = await confirm({
      title: `Discard unsaved changes to ${name}?`,
      confirmLabel: "Discard",
      destructive: true,
    });
    if (!ok) return false;
    dropUnsaved(current.path);
    active = null;
  }
  uiStore.set({ editorOverlay: null });
  return true;
}
