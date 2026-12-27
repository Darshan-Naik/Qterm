import { useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { appDialogs, createDialogQueue } from "@/lib/dialogQueue";

export type PromptOptions = {
  title: string;
  description?: string;
  placeholder?: string;
  defaultValue?: string;
  confirmLabel?: string;
};

const questions = createDialogQueue<PromptOptions, string | null>(appDialogs);

/** Imperative text prompt, like `confirm()`. Resolves the text, or null when cancelled. */
export const prompt = questions.ask;

/** One-shot host for `prompt()`; mount beside `<ConfirmHost />`. */
export function PromptHost() {
  const pending = useSyncExternalStore(questions.subscribe, questions.current);
  return pending ? <PromptDialog key={pending.id} options={pending.options} /> : null;
}

function PromptDialog({ options: state }: { options: PromptOptions }) {
  const [value, setValue] = useState(state.defaultValue ?? "");

  return (
    <Dialog open onOpenChange={(open) => !open && questions.settle(null)}>
      <DialogContent showClose={false}>
        <DialogHeader>
          <DialogTitle>{state.title}</DialogTitle>
          {state.description ? <DialogDescription className="whitespace-pre-line">{state.description}</DialogDescription> : null}
        </DialogHeader>
        <form
          className="mt-4 flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            questions.settle(value);
          }}
        >
          <Input
            autoFocus
            value={value}
            placeholder={state.placeholder}
            onChange={(e) => setValue(e.target.value)}
          />
          <div className="flex justify-end gap-2.5">
            <Button type="button" variant="ghost" onClick={() => questions.settle(null)}>
              Cancel
            </Button>
            <Button type="submit">{state.confirmLabel ?? "OK"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
