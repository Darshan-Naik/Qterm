import { useSyncExternalStore } from "react";
import { AnimatePresence } from "motion/react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { appDialogs, createDialogQueue } from "@/lib/dialogQueue";

export type ConfirmOptions = {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Destructive confirm button (default false). */
  destructive?: boolean;
  /** Starts on Cancel, so Return alone never agrees. A destructive one always does. */
  careful?: boolean;
  /** What it is about, a line each, in a small list under the description. */
  items?: string[];
  /** Offers a box to tick, by this label. */
  remember?: string;
  /** The box was ticked, and the answer was yes. */
  onRemember?: () => void;
};

const questions = createDialogQueue<ConfirmOptions, boolean>(appDialogs);

/**
 * Imperative confirm, same idea as `toast()`: call from anywhere, await the result.
 * Waits its turn behind a question already on screen. Requires `<ConfirmHost />`
 * mounted once (next to the toaster).
 */
export const confirm = questions.ask;

/** One-shot host for `confirm()` — mount beside `<ThemedToaster />`. */
export function ConfirmHost() {
  const pending = useSyncExternalStore(questions.subscribe, questions.current);
  return (
    <AnimatePresence>
      {pending ? <ConfirmDialog key={pending.id} question={pending.options} onAnswer={pending.answer} /> : null}
    </AnimatePresence>
  );
}
