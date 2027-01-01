import { useState, useSyncExternalStore } from "react";
import { AnimatePresence } from "motion/react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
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
  return (
    <AnimatePresence>
      {pending ? <PromptDialog key={pending.id} options={pending.options} onAnswer={pending.answer} /> : null}
    </AnimatePresence>
  );
}

type PromptDialogProps = { options: PromptOptions; onAnswer: (text: string | null) => void };

function PromptDialog({ options: state, onAnswer }: PromptDialogProps) {
  const [value, setValue] = useState(state.defaultValue ?? "");

  return (
    <Dialog open onOpenChange={(open) => !open && onAnswer(null)}>
      {/* One line is quick to type again, and asking would wait behind this very question. */}
      <DialogContent size="sm" showClose={false} guarded={false}>
        <form
          className="contents"
          onSubmit={(e) => {
            e.preventDefault();
            onAnswer(value);
          }}
        >
          <DialogHeader className="border-b-0 pb-2 pr-5">
            <DialogTitle>{state.title}</DialogTitle>
            {state.description ? (
              <DialogDescription className="whitespace-pre-line">{state.description}</DialogDescription>
            ) : null}
          </DialogHeader>
          <DialogBody className="pb-4 pt-1">
            <Input
              autoFocus
              aria-label={state.title}
              value={value}
              placeholder={state.placeholder}
              onChange={(e) => setValue(e.target.value)}
            />
          </DialogBody>
          <DialogFooter>
            <Button type="button" size="sm" variant="ghost" onClick={() => onAnswer(null)}>
              Cancel
            </Button>
            <Button type="submit" size="sm">
              {state.confirmLabel ?? "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
