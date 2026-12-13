import { useEffect, useRef } from "react";
import { ChevronDown, ChevronUp, X } from "lucide-react";
import { cn } from "@/lib/utils";

/** Find in the chat: a query, the match count, previous and next. */
export function ChatFindBar({
  query,
  current,
  count,
  focusToken = 0,
  placeholder = "Find in conversation",
  onQuery,
  onStep,
  onClose,
}: {
  query: string;
  current: number;
  count: number;
  focusToken?: number;
  placeholder?: string;
  onQuery: (q: string) => void;
  onStep: (by: 1 | -1) => void;
  onClose: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [focusToken]);

  const label = !query ? "" : count === 0 ? "No results" : `${current + 1}/${count}`;

  return (
    <div
      className="absolute right-3 top-2 z-20 flex items-center gap-1 rounded-md border border-border bg-popover/95 px-1.5 py-1 shadow-md backdrop-blur"
      onMouseDown={(e) => e.stopPropagation()}
    >
      <input
        ref={inputRef}
        value={query}
        onChange={(e) => onQuery(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-6 w-44 rounded-sm bg-transparent px-1.5 text-xs text-foreground outline-none placeholder:text-muted-foreground/60"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            onClose();
            return;
          }
          if (e.key === "Enter" && !e.nativeEvent.isComposing) {
            e.preventDefault();
            e.stopPropagation();
            onStep(e.shiftKey ? -1 : 1);
          }
        }}
      />
      <span
        className={cn(
          "min-w-[4.5rem] px-1 text-right text-[11px] tabular-nums text-muted-foreground",
          query && count === 0 && "text-destructive"
        )}
      >
        {label}
      </span>
      <button
        type="button"
        className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
        onClick={() => onStep(-1)}
        aria-label="Previous match"
      >
        <ChevronUp className="size-3.5" />
      </button>
      <button
        type="button"
        className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
        onClick={() => onStep(1)}
        aria-label="Next match"
      >
        <ChevronDown className="size-3.5" />
      </button>
      <button
        type="button"
        className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
        onClick={onClose}
        aria-label="Close find"
      >
        <X className="size-3.5" />
      </button>
    </div>
  );
}
