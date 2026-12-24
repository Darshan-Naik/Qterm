import { useEffect, useRef, type RefObject } from "react";
import { Plug, Sparkles, SquareSlash, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { InvocationKind } from "./invocations";
import type { PromptMenuItem } from "./promptMenuItems";

/** Over what is above the box, under it, or in the flow (a window or dialog that grows to fit). */
export type PromptMenuPlacement = "above" | "below" | "inline";

const KIND_LOOK: Record<InvocationKind, { Icon: LucideIcon; tag: string; icon: string; badge: string }> = {
  skill: { Icon: Sparkles, tag: "Skill", icon: "text-primary", badge: "bg-primary/12 text-primary" },
  command: { Icon: SquareSlash, tag: "", icon: "text-muted-foreground", badge: "" },
  mcp: { Icon: Plug, tag: "MCP", icon: "text-status-success", badge: "bg-status-success/12 text-status-success" },
};

const PLACEMENT: Record<PromptMenuPlacement, string> = {
  above: "absolute inset-x-0 bottom-full z-30 mb-2 max-h-64 shadow-lg",
  below: "absolute inset-x-0 top-full z-30 mt-1 max-h-64 shadow-lg",
  inline: "mt-1.5 max-h-48",
};

type PromptMenuListProps = {
  label: string;
  items: PromptMenuItem[];
  active: number;
  placement: PromptMenuPlacement;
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
        const look = item.kind ? KIND_LOOK[item.kind] : null;
        return (
          <li key={item.key} role="option" aria-selected={index === active}>
            <button
              type="button"
              tabIndex={-1}
              // Keep focus in the textarea, so typing carries on.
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
              {look ? <look.Icon aria-hidden className={cn("size-3.5 shrink-0", look.icon)} /> : null}
              <span className="shrink-0 font-mono text-[12px]">{item.label}</span>
              {item.hint ? (
                <span className="shrink-0 font-mono text-[11px] text-muted-foreground">{item.hint}</span>
              ) : null}
              <span className="min-w-0 flex-1 truncate text-muted-foreground">{item.detail}</span>
              {look?.tag ? (
                <span className={cn("shrink-0 rounded px-1.5 py-px text-[10px] font-medium", look.badge)}>
                  {look.tag}
                </span>
              ) : null}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
