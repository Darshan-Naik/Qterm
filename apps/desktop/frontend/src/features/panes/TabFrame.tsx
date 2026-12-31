import type { ComponentProps, MouseEvent, ReactNode } from "react";
import { motion } from "motion/react";
import { MOTION_SPRING_PILL } from "@/lib/motion";
import { cn } from "@/lib/utils";

const faded = (color: string, percent: number) => `color-mix(in oklab, ${color} ${percent}%, transparent)`;

/**
 * Every tab in a pane's strip, whatever it shows: how it looks, and what a press,
 * a double click and a middle click do. The rest of its props go on the tab
 * itself, for its menu and its drag.
 */
export function TabFrame({
  front,
  lit,
  first,
  color,
  accentId,
  onSelect,
  onKeep,
  onMiddleClick,
  children,
  ...props
}: Omit<ComponentProps<"div">, "color" | "onSelect"> & {
  /** The one its pane shows. */
  front: boolean;
  /** Its pane is the one being worked in, or its menu is open. */
  lit: boolean;
  first: boolean;
  /** The line along its top: its project's or its bot's colour. */
  color: string | undefined;
  /** The front tab's line glides between the tabs that share this. */
  accentId?: string;
  onSelect: () => void;
  /** Makes a tab only being looked at one that stays. */
  onKeep?: () => void;
  /** Left out for a tab that isn't closed that way. */
  onMiddleClick?: () => void;
  children: ReactNode;
}) {
  const onButton = (e: MouseEvent) => !!(e.target as HTMLElement).closest("button");
  const line = "pointer-events-none absolute inset-x-0 top-0 h-[2px]";
  return (
    <div
      role="tab"
      aria-selected={front}
      tabIndex={front ? 0 : -1}
      {...props}
      className={cn(
        "group/tab relative flex h-full min-w-0 max-w-[216px] shrink-0 cursor-pointer items-center gap-2 overflow-hidden px-3 text-xs shadow-[inset_-1px_0_0_var(--border)] transition-[background-color,color,opacity] focus-ring-inset",
        !first &&
          "-ml-px before:pointer-events-none before:absolute before:inset-y-0 before:left-0 before:w-px before:bg-border",
        front
          ? cn("bg-panel", lit ? "text-foreground" : "text-foreground/75 hover:text-foreground")
          : "text-muted-foreground opacity-70 hover:bg-hover hover:text-foreground hover:opacity-100"
      )}
      onMouseDown={(e) => {
        // Keeps the middle button from starting to scroll the strip.
        if (e.button === 1) {
          e.preventDefault();
          e.stopPropagation();
        } else if (e.button === 0 && !onButton(e)) onSelect();
      }}
      onAuxClick={(e) => {
        if (e.button !== 1) return;
        e.preventDefault();
        e.stopPropagation();
        onMiddleClick?.();
      }}
      onDoubleClick={(e) => {
        if (!onButton(e)) onKeep?.();
      }}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
        e.preventDefault();
        onSelect();
      }}
    >
      {front && accentId ? (
        <motion.span
          layoutId={accentId}
          aria-hidden
          transition={MOTION_SPRING_PILL}
          className={line}
          style={{ backgroundColor: color && !lit ? faded(color, 45) : color }}
        />
      ) : (
        <span
          aria-hidden
          className={cn(line, "transition-colors")}
          style={{ backgroundColor: color && !front ? faded(color, 20) : color }}
        />
      )}
      {children}
    </div>
  );
}
