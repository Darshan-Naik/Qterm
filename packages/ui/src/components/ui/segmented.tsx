import { useId, type KeyboardEvent } from "react";
import { motion } from "motion/react";
import { follow } from "@/lib/motion";
import { cn } from "@/lib/utils";

export type SegmentedOption<T extends string> = {
  value: T;
  label: string;
  hint?: string;
  tone?: "default" | "danger";
};

/**
 * A few choices side by side, one of them on. The mark slides to what was
 * picked, so which one changed is never a question. The arrows pick too.
 */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  onClear,
  label,
  disabled,
  size = "sm",
  fullWidth,
  className,
}: {
  value: T | null;
  options: readonly SegmentedOption<T>[];
  onChange: (next: T) => void;
  /** Picking the one that is on clears it. */
  onClear?: () => void;
  label: string;
  disabled?: boolean;
  /** sm sits in a settings row (26px), md in a page toolbar (32px). */
  size?: "sm" | "md";
  /** Fills the row with equal parts. */
  fullWidth?: boolean;
  className?: string;
}) {
  const mark = useId();
  const active = options.findIndex((o) => o.value === value);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (disabled || options.length === 0) return;
    const last = options.length - 1;
    let to: number;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") to = active === last ? 0 : active + 1;
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp") to = active <= 0 ? last : active - 1;
    else if (event.key === "Home") to = 0;
    else if (event.key === "End") to = last;
    else return;
    event.preventDefault();
    const next = options[to].value;
    if (next !== value) onChange(next);
    event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')[to]?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={onKeyDown}
      className={cn(
        // self-start: in a column of fields the track hugs its labels.
        "inline-flex shrink-0 rounded-lg border border-border/80 bg-muted/60 p-0.5",
        size === "md" && "h-8 items-center",
        fullWidth ? "flex w-full" : "self-start",
        disabled && "opacity-45",
        className
      )}
    >
      {options.map((option, i) => {
        const on = i === active;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={on}
            // One stop for Tab, even with nothing picked yet.
            tabIndex={i === Math.max(active, 0) ? 0 : -1}
            disabled={disabled}
            title={on && onClear ? "Chosen · click to clear" : option.hint}
            onClick={() => (on ? onClear?.() : onChange(option.value))}
            className={cn(
              "relative rounded-md px-2.5 font-medium transition-colors focus-ring",
              size === "md" ? "inline-flex h-full items-center justify-center text-sm" : "py-0.5 text-xs",
              fullWidth && "flex-1",
              !on && "text-muted-foreground hover:text-foreground",
              on && (option.tone === "danger" ? "text-destructive" : "text-foreground")
            )}
          >
            {on ? (
              <motion.span
                layoutId={mark}
                // Only the slide between options: a page that scrolls or
                // reflows must not make it chase its own place.
                layoutDependency={value}
                transition={follow}
                className="absolute inset-0 rounded-md bg-accent shadow-sm ring-1 ring-border/70"
              />
            ) : null}
            <span className="relative">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
