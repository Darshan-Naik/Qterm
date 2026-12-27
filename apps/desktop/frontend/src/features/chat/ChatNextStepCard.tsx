import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { shortcutLabel } from "@/lib/shortcutLabel";
import type { ChatItem } from "./types";

/**
 * The box under the last reply when it ended on a question: where things
 * stand, what the agent asks, and a button per answer it expects. A button
 * sends its label as the user's next message.
 */
export function ChatNextStepCard({
  item,
  shortcut = false,
  onPick,
  onDismiss,
}: {
  item: ChatItem;
  /** The message box beside it takes the first answer on ⌘⏎. */
  shortcut?: boolean;
  onPick: (answer: string) => void;
  onDismiss: () => void;
}) {
  const recap = (item.summary || "").trim();
  const ask = (item.text || "").trim();
  const actions = (item.actions || []).filter((a) => a.label.trim());

  return (
    <div className="relative rounded-lg border border-border/60 bg-muted/15 px-3.5 py-2.5 text-[12.5px]">
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss"
        className="absolute right-2 top-2 flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      >
        <X className="size-3.5" />
      </button>
      {recap ? <p className="pr-8 leading-relaxed text-muted-foreground">{recap}</p> : null}
      <p className={recap ? "mt-1.5 pr-8 font-medium text-foreground/95" : "pr-8 font-medium text-foreground/95"}>
        {ask}
      </p>
      {actions.length > 0 ? (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {actions.map((action, idx) => (
            <Button
              key={action.id || action.label}
              type="button"
              size="sm"
              variant={idx === 0 ? "default" : "outline"}
              className="h-7 gap-1.5 px-2.5 text-[12px]"
              onClick={() => onPick(action.label)}
            >
              {action.label}
              {shortcut && idx === 0 ? (
                <Kbd className="h-4 border-primary-foreground/30 bg-transparent px-1 text-primary-foreground/80">
                  {shortcutLabel("mod", "enter")}
                </Kbd>
              ) : null}
            </Button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
