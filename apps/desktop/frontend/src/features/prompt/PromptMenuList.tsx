import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { cn } from "@/lib/utils";
import { CHIP_LOOK } from "./chipLook";
import type { PromptMenuItem } from "./promptMenuItems";
import type { PromptTokenKind } from "./tokens";

/** Over what is above the box, under it, or in the flow (a window or dialog that grows to fit). */
export type PromptMenuPlacement = "above" | "below" | "inline";

const PLACEMENT: Record<PromptMenuPlacement, string> = {
  above: "absolute inset-x-0 bottom-full z-30 mb-2 max-h-64 shadow-lg",
  below: "absolute inset-x-0 top-full z-30 mt-1 max-h-64 shadow-lg",
  inline: "mt-1.5 max-h-48",
};

/** Names read as names; what is typed as it stands is in the code face. */
const NAMED: ReadonlySet<PromptTokenKind | undefined> = new Set(["session", "project", "agent"] as const);
/** Said at the end of a row, where the icon alone wouldn't. */
const TAGGED: ReadonlySet<PromptTokenKind | undefined> = new Set(["skill", "mcp", "session", "project", "agent"] as const);

type PromptMenuListProps = {
  label: string;
  items: PromptMenuItem[];
  active: number;
  placement: PromptMenuPlacement;
  /** Draws a row's own icon; null leaves it its kind's. */
  iconOf?: (item: PromptMenuItem) => ReactNode;
  /** Set right before a keyboard move, so only those scroll the list. */
  keyboardMove: RefObject<boolean>;
  onHover: (index: number) => void;
  onPick: (index: number) => void;
};

export function PromptMenuList({
  label,
  items,
  active,
  placement,
  iconOf,
  keyboardMove,
  onHover,
  onPick,
}: PromptMenuListProps) {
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
      className={cn(
        "overflow-y-auto rounded-xl border border-border bg-popover p-1 text-left text-popover-foreground",
        PLACEMENT[placement]
      )}
    >
      {items.map((item, index) => {
        const look = item.kind ? CHIP_LOOK[item.kind] : null;
        return (
          <li key={item.key} role="option" aria-selected={index === active}>
            <button
              type="button"
              tabIndex={-1}
              // Keep focus in the box, so typing carries on.
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => onHover(index)}
              onClick={(e) => {
                e.stopPropagation();
                onPick(index);
              }}
              className={cn(
                "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12.5px]",
                index === active ? "bg-accent text-accent-foreground" : "text-foreground"
              )}
            >
              {iconOf?.(item) ??
                (look ? (
                  <look.Icon
                    aria-hidden
                    className={cn("size-3.5 shrink-0", item.kind === "command" ? "text-muted-foreground" : look.tone)}
                    style={item.color ? { color: item.color } : undefined}
                  />
                ) : null)}
              <span className={cn("max-w-[60%] shrink-0 truncate text-[12px]", !NAMED.has(item.kind) && "font-mono")}>
                {item.label}
              </span>
              {item.hint ? (
                <span className="shrink-0 font-mono text-[11px] text-muted-foreground">{item.hint}</span>
              ) : null}
              <span className="min-w-0 flex-1 truncate text-muted-foreground">{item.detail}</span>
              {look && TAGGED.has(item.kind) ? (
                <span className="shrink-0 text-[10.5px] text-muted-foreground">{look.name}</span>
              ) : null}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
