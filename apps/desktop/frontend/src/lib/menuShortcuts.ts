/** Menu shortcut labels — always reflect current (possibly rebound) bindings. */
import { effectiveChords, formatChord, type ShortcutId } from "@/lib/shortcuts";
import { uiStore } from "@/store/ui";

function label(id: ShortcutId): string {
  const first = effectiveChords(id, uiStore.get().keybindings)[0];
  return first ? formatChord(first) : "";
}

export const TerminalShortcuts = {
  get rename() {
    return { label: label("renameTerminal") };
  },
  get close() {
    return { label: label("closePane") };
  },
  get delete() {
    return { label: label("deleteTerminal") };
  },
  get splitRight() {
    return { label: label("splitRight") };
  },
  get splitDown() {
    return { label: label("splitDown") };
  },
  get next() {
    return { label: label("cycleTerminalNext") };
  },
  get prev() {
    return { label: label("cycleTerminalPrev") };
  },
  get copyLastOutput() {
    return { label: label("copyLastOutput") };
  },
};

export const ProjectShortcuts = {
  get newTerminal() {
    return { label: label("newTerminalInProject") };
  },
  get rename() {
    return { label: label("renameProject") };
  },
  get reveal() {
    return { label: label("revealProject") };
  },
  get remove() {
    return { label: label("removeProject") };
  },
  get gitToolkit() {
    return { label: label("gitToolkit") };
  },
};
