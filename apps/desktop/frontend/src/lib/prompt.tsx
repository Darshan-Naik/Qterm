import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

export type PromptOptions = {
  title: string;
  description?: string;
  placeholder?: string;
  defaultValue?: string;
  confirmLabel?: string;
};

type Pending = PromptOptions & { resolve: (value: string | null) => void };

let pending: Pending | null = null;
const listeners = new Set<(p: Pending | null) => void>();

function emit() {
  for (const listener of listeners) listener(pending);
}

/** Imperative text prompt, like `confirm()`. Resolves the text, or null when cancelled. */
export function prompt(options: PromptOptions): Promise<string | null> {
  if (pending) pending.resolve(null);
  return new Promise((resolve) => {
    pending = { ...options, resolve };
    emit();
  });
}

function settle(value: string | null) {
  const current = pending;
  pending = null;
  emit();
  current?.resolve(value);
}

/** One-shot host for `prompt()`; mount beside `<ConfirmHost />`. */
export function PromptHost() {
  const [state, setState] = useState<Pending | null>(null);
  const [value, setValue] = useState("");

  useEffect(() => {
    const listener = (next: Pending | null) => {
      setState(next);
      setValue(next?.defaultValue ?? "");
    };
    listeners.add(listener);
    listener(pending);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  if (!state) return null;

  return (
    <Dialog open onOpenChange={(open) => !open && settle(null)}>
      <DialogContent showClose={false}>
        <DialogHeader>
          <DialogTitle>{state.title}</DialogTitle>
          {state.description ? <DialogDescription>{state.description}</DialogDescription> : null}
        </DialogHeader>
        <form
          className="mt-4 flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            settle(value);
          }}
        >
          <Input
            autoFocus
            value={value}
            placeholder={state.placeholder}
            onChange={(e) => setValue(e.target.value)}
          />
          <div className="flex justify-end gap-2.5">
            <Button type="button" variant="ghost" onClick={() => settle(null)}>
              Cancel
            </Button>
            <Button type="submit">{state.confirmLabel ?? "OK"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
