import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { appDialogs, createDialogQueue } from "@/lib/dialogQueue";

export type ConfirmOptions = {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Destructive confirm button (default false). */
  destructive?: boolean;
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
  if (!pending) return null;
  const state = pending.options;

  return (
    <Dialog key={pending.id} open onOpenChange={(open) => !open && questions.settle(false)}>
      <DialogContent showClose={false}>
        <DialogHeader>
          <DialogTitle>{state.title}</DialogTitle>
          {state.description ? (
            <DialogDescription className="whitespace-pre-line">{state.description}</DialogDescription>
          ) : null}
        </DialogHeader>
        <div className="mt-5 flex justify-end gap-2.5">
          <Button variant="ghost" autoFocus={!!state.destructive} onClick={() => questions.settle(false)}>
            {state.cancelLabel ?? "Cancel"}
          </Button>
          <Button
            variant={state.destructive ? "destructive" : "default"}
            autoFocus={!state.destructive}
            onClick={() => questions.settle(true)}
          >
            {state.confirmLabel ?? "Confirm"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
