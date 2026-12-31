import { useMemo, useRef, useState } from "react";
import { Check, GitBranch, Search } from "lucide-react";
import { ProjectDot } from "@/components/project";
import { cn } from "@/lib/utils";
import { filterPlaceOptions, type QuickEntryOption } from "./quickEntryChoices";

type QuickEntryOptionsProps = {
  options: QuickEntryOption[];
  empty?: string;
  onPick: (id: string) => void;
  onClose: () => void;
};

/**
 * Searchable project and worktree picker opened inline under the Quick Entry
 * card so the window grows to fit instead of clipping a floating popover.
 */
export function QuickEntryOptions({ options, empty, onPick, onClose }: QuickEntryOptionsProps) {
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);
  const needle = query.trim();
  const visible = useMemo(() => filterPlaceOptions(options, query), [options, query]);
  const shownIds = useMemo(() => new Set(visible.map((o) => o.id)), [visible]);

  const moveFocus = (delta: number) => {
    const items = Array.from(containerRef.current?.querySelectorAll<HTMLButtonElement>("button:not([disabled])") ?? []);
    if (items.length === 0) return;
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = at < 0 ? (delta > 0 ? items[0] : items[items.length - 1]) : items[(at + delta + items.length) % items.length];
    next?.focus();
  };

  return (
    <div
      ref={containerRef}
      role="listbox"
      aria-label="Project"
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") {
          e.preventDefault();
          onClose();
          return;
        }
        if (e.key === "ArrowDown") {
          e.preventDefault();
          moveFocus(1);
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          moveFocus(-1);
        }
      }}
      className="mt-1.5 overflow-hidden rounded-xl border border-border bg-popover text-xs text-popover-foreground"
    >
      <div className="flex items-center gap-2 border-b border-border/60 px-2.5 py-1.5">
        <Search className="size-3.5 shrink-0 text-muted-foreground" />
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && visible[0]) {
              e.preventDefault();
              onPick(visible[0].id);
            }
          }}
          placeholder="Search projects"
          aria-label="Search projects"
          className="h-6 min-w-0 flex-1 bg-transparent text-xs text-foreground outline-none placeholder:text-muted-foreground"
        />
      </div>
      <div className="max-h-60 overflow-y-auto p-1">
        {visible.length === 0 ? (
          <p className="px-2.5 py-3 text-center text-xs text-muted-foreground">
            {options.length === 0 && empty ? empty : "No matching projects."}
          </p>
        ) : (
          visible.map((option) => {
            const indent = Boolean(option.nested && (!needle || (option.parentId && shownIds.has(option.parentId))));
            const text =
              option.nested && !indent && option.parentName
                ? `${option.parentName} · ${option.label}`
                : option.label;
            return (
              <button
                key={option.id}
                type="button"
                role="option"
                disabled={option.disabled}
                aria-selected={Boolean(option.checked)}
                onClick={() => onPick(option.id)}
                className={cn(
                  "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-hover focus-visible:bg-hover focus-ring-inset disabled:pointer-events-none disabled:opacity-45",
                  indent && "pl-6"
                )}
              >
                {option.nested ? (
                  <GitBranch className="size-3 shrink-0 text-muted-foreground" />
                ) : option.color ? (
                  <ProjectDot color={option.color} className="size-2" />
                ) : null}
                <span className="min-w-0 flex-1 truncate">{text}</span>
                {option.checked ? <Check className="size-3.5 shrink-0 text-foreground" /> : null}
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
