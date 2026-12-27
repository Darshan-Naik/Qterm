import { Check, GitBranch } from "lucide-react";
import { ProjectDot } from "@/components/project";
import { cn } from "@/lib/utils";
import type { QuickEntryOption } from "./quickEntryChoices";

type QuickEntryOptionsProps = {
  label: string;
  options: QuickEntryOption[];
  activeIdx: number;
  empty?: string;
  /** A field above a long list, to find one by name. */
  search?: { value: string; onChange: (query: string) => void };
  onHover: (idx: number) => void;
  onPick: (id: string) => void;
};

/**
 * A picker's choices, opened inline under the top row. The window only
 * hugs the box, so a floating menu would be cut off.
 */
export function QuickEntryOptions({ label, options, activeIdx, empty, search, onHover, onPick }: QuickEntryOptionsProps) {
  return (
    <div role="listbox" aria-label={label} className="max-h-48 overflow-y-auto border-b border-border/40 py-1">
      {search ? (
        <input
          autoFocus
          value={search.value}
          onChange={(e) => search.onChange(e.target.value)}
          placeholder="Search…"
          aria-label={`Search ${label}s`}
          className="w-full bg-transparent px-3 py-1.5 text-[12.5px] outline-none placeholder:text-muted-foreground/70"
        />
      ) : null}
      {options.map((option, idx) => (
        <div key={option.id}>
          {idx > 0 && option.section !== options[idx - 1]?.section ? (
            <div className="mx-3 my-1 h-px bg-border/50" />
          ) : null}
          <button
            type="button"
            role="option"
            aria-selected={Boolean(option.checked)}
            className={cn(
              "flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12.5px] hover:bg-secondary/50",
              idx === activeIdx && "bg-secondary/60",
              option.checked ? "font-medium text-foreground" : "text-muted-foreground"
            )}
            onMouseEnter={() => onHover(idx)}
            onClick={() => onPick(option.id)}
          >
            {option.nested ? <GitBranch className="ml-4 size-3 shrink-0 opacity-60" /> : null}
            {option.color ? <ProjectDot color={option.color} className="size-2" /> : null}
            <span className="truncate">{option.label}</span>
            {option.hint ? (
              <span className="min-w-0 truncate text-[11.5px] font-normal text-muted-foreground/70">
                {option.hint}
              </span>
            ) : null}
            {option.checked ? <Check className="ml-auto size-3.5 shrink-0 opacity-70" /> : null}
          </button>
        </div>
      ))}
      {!options.length && empty ? (
        <p className="px-3 py-2 text-[12px] text-muted-foreground">{empty}</p>
      ) : null}
    </div>
  );
}
