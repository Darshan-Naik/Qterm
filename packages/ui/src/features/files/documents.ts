import { checkoutOfFile } from "@/lib/checkout";
import { uiStore } from "@/store/store";
import { FsReadAbsolute, FsWriteAbsolute } from "../../../wailsjs/go/main/App";
import { editorAutoSave } from "./autoSavePref";
import { DocumentShelf } from "./documentShelf";

// Free of the editor and of what opens tabs: the panes and the tree ask here
// too. What only those can do, they hand in.

let reveal: (absPath: string) => void = () => undefined;
/** How a file is brought into view (features/files/open.ts). */
export const setDocumentReveal = (fn: typeof reveal) => {
  reveal = fn;
};

const goneListeners = new Set<(absPath: string) => void>();
/** Hears of files let go of here, for what else is kept of them. */
export const onDocumentGone = (fn: (absPath: string) => void) => goneListeners.add(fn);

/** Every file open in this window. */
export const documents = new DocumentShelf({
  read: FsReadAbsolute,
  write: FsWriteAbsolute,
  autoSaves: editorAutoSave.get,
  reveal: (absPath) => reveal(absPath),
  shownAs: (absPath) => checkoutOfFile(absPath, uiStore.get())?.path || absPath,
  onGone: (absPath) => {
    for (const fn of goneListeners) fn(absPath);
  },
});

editorAutoSave.subscribe(() => {
  if (editorAutoSave.get()) documents.autoSaveAll();
});
