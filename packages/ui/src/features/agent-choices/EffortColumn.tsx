import type { KeyboardEvent, Ref } from "react";
import { Check } from "lucide-react";
import { effortLabel } from "@/features/chat/composer/effortLabel";
import { cn } from "@/lib/utils";
import { moveFocus } from "./moveFocus";

type EffortColumnProps = {
  /** Those of the model it would run on. */
  efforts: readonly string[];
  value?: string;
  /** What the model runs at by itself, when the agent says. */
  defaultEffort?: string;
  /** Said where there are none. */
  empty: string;
  disabled?: boolean;
  listRef: Ref<HTMLDivElement>;
  onPick: (effort: string) => void;
  /** Back to the search, from the keyboard. */
  onLeave: () => void;
};

/** How hard it thinks: a column of its own in the picker, always. */
export function EffortColumn({ efforts, value, defaultEffort, empty, disabled, listRef, onPick, onLeave }: EffortColumnProps) {
  // Its own keys, kept from the list's: up and down go round the levels, left
  // goes back to the search, Enter presses the level.
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === "Escape" || event.key === "Tab") return;
    event.stopPropagation();
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      onLeave();
    } else if (moveFocus(event.currentTarget, '[role="radio"]:not(:disabled)', event.key)) {
      event.preventDefault();
    }
  };
  const tabStop = efforts.includes(value ?? "") ? value : efforts[0];
  return (
    <div className="flex w-29 shrink-0 flex-col border-l border-border/60 bg-muted/20">
      <div className="border-b border-border/60 px-3 py-1.5 text-xs leading-6 text-muted-foreground">Effort</div>
      {efforts.length > 0 ? (
        <div
          ref={listRef}
          role="radiogroup"
          aria-label="Reasoning effort"
          onKeyDown={onKeyDown}
          className="flex min-h-0 flex-1 flex-col overflow-y-auto p-1"
        >
          {efforts.map((level) => (
            <button
              key={level}
              type="button"
              role="radio"
              // One stop for Tab: the level in force, or the first.
              tabIndex={level === tabStop ? 0 : -1}
              aria-checked={level === value}
              disabled={disabled}
              onClick={() => onPick(level)}
              className="flex w-full shrink-0 items-center gap-2 rounded-md px-2 py-1.5 pointer-coarse:min-h-10 text-left text-xs transition-colors hover:bg-hover focus-ring-inset disabled:pointer-events-none disabled:opacity-45"
            >
              <span className={cn("min-w-0 flex-1 truncate", level === value && "font-medium")}>{effortLabel(level)}</span>
              {level === value ? (
                <Check className="size-3.5 shrink-0 text-primary" />
              ) : level === defaultEffort ? (
                <span className="shrink-0 text-meta text-muted-foreground/70">Default</span>
              ) : null}
            </button>
          ))}
        </div>
      ) : (
        <span className="px-3 py-2.5 text-meta text-muted-foreground">{empty}</span>
      )}
    </div>
  );
}
