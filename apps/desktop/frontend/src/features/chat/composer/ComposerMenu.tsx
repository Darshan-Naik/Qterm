import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { INVOCATION_ICON, INVOCATION_LABEL } from "../ChatInvocationChip";
import type { ChatInvocationKind } from "../invocations";

/** One row of the menu above the box: a command to run or a file to mention. */
export type ComposerMenuItem = {
  key: string;
  label: string;
  /** A skill or MCP server: marked with its icon and a tag. */
  kind?: ChatInvocationKind;
  /** Shown after the label in the same face (a command's arguments). */
  hint?: string;
  detail?: string;
};

type ComposerMenuProps = {
  label: string;
  items: ComposerMenuItem[];
  active: number;
  /** Set right before a keyboard move, so only those scroll the list. */
  keyboardMove: React.MutableRefObject<boolean>;
  onHover: (index: number) => void;
  onPick: (index: number) => void;
};

export function ComposerMenu({ label, items, active, keyboardMove, onHover, onPick }: ComposerMenuProps) {
  const listRef = useRef<HTMLUListElement>(null);

  // Keep the highlighted row on screen as the arrow keys move through a long
  // list. Only for keyboard moves: scrolling under the pointer would slide
  // the list out from under it.
  useEffect(() => {
    if (!keyboardMove.current) return;
    keyboardMove.current = false;
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [active, keyboardMove]);

  return (
    <ul
      ref={listRef}
      role="listbox"
      aria-label={label}
      className="absolute inset-x-0 bottom-full z-30 mb-2 max-h-64 overflow-y-auto rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-lg"
    >
      {items.map((item, index) => (
        <li key={item.key} role="option" aria-selected={index === active}>
          <button
            type="button"
            // Keep focus in the textarea, so typing carries on.
            onMouseDown={(e) => e.preventDefault()}
            onMouseEnter={() => onHover(index)}
            onClick={() => onPick(index)}
            className={cn(
              "flex w-full gap-2 rounded-md px-2 py-1.5 text-left text-[12.5px]",
              item.kind ? "items-center" : "items-baseline",
              index === active ? "bg-accent text-accent-foreground" : "text-foreground"
            )}
          >
            {item.kind ? kindIcon(item.kind) : null}
            <span className="shrink-0 font-mono text-[12px]">{item.label}</span>
            {item.hint ? (
              <span className="shrink-0 font-mono text-[11px] text-muted-foreground">{item.hint}</span>
            ) : null}
            {item.detail ? (
              <span className="min-w-0 flex-1 truncate text-muted-foreground">{item.detail}</span>
            ) : null}
            {item.kind ? (
              <span
                className={cn(
                  "ml-auto shrink-0 rounded px-1.5 py-px text-[10px] font-medium",
                  item.kind === "skill" ? "bg-primary/12 text-primary" : "bg-status-success/12 text-status-success"
                )}
              >
                {INVOCATION_LABEL[item.kind]}
              </span>
            ) : null}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** The icon a skill or MCP row starts with. */
function kindIcon(kind: ChatInvocationKind) {
  const Icon = INVOCATION_ICON[kind];
  return (
    <Icon
      className={cn("size-3.5 shrink-0", kind === "skill" ? "text-primary" : "text-status-success")}
      aria-hidden
    />
  );
}
