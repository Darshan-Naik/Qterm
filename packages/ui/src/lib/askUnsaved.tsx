import { useSyncExternalStore } from "react";
import { AnimatePresence } from "motion/react";
import { UnsavedDialog } from "@/components/ui/unsaved-dialog";
import { appDialogs, createDialogQueue } from "@/lib/dialogQueue";
import { settleUnsaved, unsavedQuestion, type UnsavedAnswer, type UnsavedFile } from "@/lib/unsavedFiles";
import { applyUnsaved, unsavedAmong } from "@/lib/unsavedWork";
import { ApplyUnsaved, UnsavedIn } from "../../wailsjs/go/main/App";

const questions = createDialogQueue<UnsavedFile[], UnsavedAnswer>(appDialogs);

/** Save, Don't save or Cancel, for unsaved text whose place is about to go. */
export const askAboutUnsaved = questions.ask;

/** Whether what holds this text, in this window, may be closed. Keys are the files' absolute paths. */
export const settleFiles = (keys: readonly string[]): Promise<boolean> =>
  settleUnsaved({ files: unsavedAmong(keys), ask: askAboutUnsaved, apply: applyUnsaved });

/** The same for whole folders (a project, a worktree), whichever window their files are open in. */
export async function settleFolders(folders: readonly string[]): Promise<boolean> {
  return settleUnsaved({
    files: (await UnsavedIn([...folders])) ?? [],
    ask: askAboutUnsaved,
    apply: async (keys, action) => (await ApplyUnsaved(keys, action)) ?? [],
  });
}

/** One-shot host for the question, mounted beside `<ConfirmHost />`. */
export function UnsavedHost() {
  const pending = useSyncExternalStore(questions.subscribe, questions.current);
  return (
    <AnimatePresence>
      {pending ? (
        <UnsavedDialog key={pending.id} {...unsavedQuestion(pending.options)} onAnswer={pending.answer} />
      ) : null}
    </AnimatePresence>
  );
}
