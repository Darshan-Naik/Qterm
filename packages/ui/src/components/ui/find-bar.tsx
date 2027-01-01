import { useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { CaseSensitive, ChevronDown, ChevronUp, Regex, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { IconButton } from "./icon-button";
import { FLOATING } from "./surfaces";

export type FindToggle = { on: boolean; toggle: () => void };

/**
 * Find in a view, floated over its top right corner: Enter for the next match,
 * Shift+Enter for the one before, Escape to close. Focus goes back to where it
 * was. What it finds is the view's own business.
 */
export function FindBar({
  query,
  current,
  count,
  capped = false,
  focusToken = 0,
  placeholder,
  onQuery,
  onStep,
  onClose,
  matchCase,
  regex,
  className,
  children,
}: {
  query: string;
  /** The match being looked at, from 0; below that while none is. */
  current: number;
  count: number;
  /** There are more than were counted. */
  capped?: boolean;
  /** Changed each time find is asked for, which puts the cursor back in it. */
  focusToken?: number;
  placeholder: string;
  onQuery: (query: string) => void;
  onStep: (by: 1 | -1) => void;
  onClose: () => void;
  matchCase?: FindToggle;
  regex?: FindToggle;
  className?: string;
  /** Controls of the view's own, before the arrows. */
  children?: ReactNode;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const cameFrom = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const active = document.activeElement;
    if (active instanceof HTMLElement && active !== document.body && active !== inputRef.current) cameFrom.current = active;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [focusToken]);

  const close = () => {
    onClose();
    const from = cameFrom.current;
    requestAnimationFrame(() => {
      if (from?.isConnected && from.getClientRects().length > 0) from.focus();
    });
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") close();
    else if (event.key === "Enter" && event.target === inputRef.current && !event.nativeEvent.isComposing)
      onStep(event.shiftKey ? -1 : 1);
    else return;
    event.preventDefault();
    event.stopPropagation();
  };

  const toggles = [
    { ...matchCase, label: "Match case", icon: <CaseSensitive /> },
    { ...regex, label: "Use regular expression", icon: <Regex /> },
  ];
  const place = current < 0 ? `${count}` : `${current + 1}/${count}`;

  return (
    <div
      data-find-bar=""
      onKeyDown={onKeyDown}
      onMouseDown={(event) => event.stopPropagation()}
      className={cn(FLOATING, "absolute right-3 top-2 z-30 flex items-center gap-1 px-1.5 py-1", className)}
    >
      <input
        ref={inputRef}
        value={query}
        onChange={(event) => onQuery(event.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-6 w-44 rounded-sm bg-transparent px-1.5 text-xs text-foreground outline-none placeholder:text-muted-foreground/70"
      />
      {toggles.map(({ label, icon, on, toggle }) =>
        toggle ? (
          <IconButton
            key={label}
            label={label}
            aria-pressed={on}
            onClick={() => {
              toggle();
              inputRef.current?.focus();
            }}
            className={cn(on && "bg-primary/15 text-primary hover:bg-primary/20 hover:text-primary")}
          >
            {icon}
          </IconButton>
        ) : null
      )}
      {children}
      <span aria-live="polite" className="min-w-[3.25rem] text-right text-meta tabular-nums text-muted-foreground">
        {!query ? "" : count === 0 ? "No results" : `${place}${capped ? "+" : ""}`}
      </span>
      <IconButton label="Previous match (⇧↵)" onClick={() => onStep(-1)} disabled={count === 0}>
        <ChevronUp />
      </IconButton>
      <IconButton label="Next match (↵)" onClick={() => onStep(1)} disabled={count === 0}>
        <ChevronDown />
      </IconButton>
      <IconButton label="Close (Esc)" onClick={close}>
        <X />
      </IconButton>
    </div>
  );
}
