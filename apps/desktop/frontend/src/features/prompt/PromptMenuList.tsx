import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { cn } from "@/lib/utils";
import { CHIP_LOOK } from "./chipLook";
import type { PromptMenuItem } from "./promptMenuItems";
import { PLACEMENT, type PromptMenuPlacement } from "./promptMenuPlacement";
import type { PromptTokenKind } from "./tokens";

/** Names read as names; what is typed as it stands is in the code face. */
const NAMED: ReadonlySet<PromptTokenKind | undefined> = new Set(["session", "project", "agent"] as const);
/** Said at the end of a row, where the icon alone wouldn't. */
const TAGGED: ReadonlySet<PromptTokenKind | undefined> = new Set(["skill", "mcp", "session", "project", "agent"] as const);

type PromptMenuListProps = {
  label: string;
  items: PromptMenuItem[];
  /** Said where there is nothing to list. */
  empty?: string | null;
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
  empty,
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
        "overflow-y-auto rounded-lg border border-border bg-popover p-1 text-left text-popover-foreground",
        PLACEMENT[placement]
      )}
    >
      {items.length === 0 && empty ? (
        <li role="status" className="px-2.5 py-2 text-xs text-muted-foreground">
          {empty}
        </li>
      ) : null}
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
                "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm",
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
              <span className={cn("max-w-[60%] shrink-0 truncate text-xs", !NAMED.has(item.kind) && "font-mono")}>
                {item.label}
              </span>
              <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground" title={item.detail}>
                {item.detail}
              </span>
              {look && TAGGED.has(item.kind) ? (
                <span className="shrink-0 text-meta text-muted-foreground">{look.name}</span>
              ) : null}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
