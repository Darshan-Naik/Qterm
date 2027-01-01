import { useId, useState } from "react";
import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { ConfirmOptions } from "@/lib/confirm";

type ConfirmDialogProps = { question: ConfirmOptions; onAnswer: (yes: boolean) => void };

/** A question the app asks before it does something; `confirm()` puts it up. */
export function ConfirmDialog({ question, onAnswer }: ConfirmDialogProps) {
  const { title, description, items = [], destructive = false, careful = destructive, remember, onRemember } = question;
  const [remembered, setRemembered] = useState(false);
  const rememberId = useId();
  const agree = () => {
    if (remembered) onRemember?.();
    onAnswer(true);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onAnswer(false)}>
      <DialogContent size="sm" showClose={false}>
        <DialogHeader className="border-b-0 pb-2 pr-5">
          <div className="flex items-start gap-3">
            {destructive ? (
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-destructive/15 text-destructive">
                <TriangleAlert className="size-5" />
              </span>
            ) : null}
            <div className="flex min-w-0 flex-col gap-1">
              <DialogTitle className="[overflow-wrap:anywhere]">{title}</DialogTitle>
              {description ? (
                <DialogDescription className="whitespace-pre-line [overflow-wrap:anywhere]">{description}</DialogDescription>
              ) : null}
            </div>
          </div>
          {items.length ? (
            <ul className="mt-3 max-h-40 divide-y divide-border/40 overflow-y-auto rounded-lg border border-border/60 bg-card/40">
              {items.map((item, i) => (
                <li key={i} className="whitespace-pre-line px-3 py-1.5 text-xs text-foreground/90 [overflow-wrap:anywhere]">
                  {item}
                </li>
              ))}
            </ul>
          ) : null}
        </DialogHeader>
        <DialogFooter>
          {remember ? (
            <label htmlFor={rememberId} className="mr-auto flex items-center gap-2 text-xs text-muted-foreground">
              <input
                id={rememberId}
                type="checkbox"
                checked={remembered}
                onChange={(e) => setRemembered(e.target.checked)}
                className="accent-primary"
              />
              {remember}
            </label>
          ) : null}
          {/* Return must never fire what can't be taken back, so that starts on Cancel. */}
          <Button size="sm" variant="ghost" autoFocus={careful} onClick={() => onAnswer(false)}>
            {question.cancelLabel ?? "Cancel"}
          </Button>
          <Button size="sm" variant={destructive ? "destructive" : "default"} autoFocus={!careful} onClick={agree}>
            {question.confirmLabel ?? "Confirm"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
