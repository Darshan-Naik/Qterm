import { Check, GitBranch } from "lucide-react";
import { ProjectDot } from "@/components/project";
import { cn } from "@/lib/utils";
import type { QuickEntryOption } from "./quickEntryChoices";

type QuickEntryOptionsProps = {
  label: string;
  options: QuickEntryOption[];
  activeIdx: number;
  empty?: string;
  onHover: (idx: number) => void;
  onPick: (id: string) => void;
};

/**
 * A picker's choices, opened inline under the top row. The window only
 * hugs the box, so a floating menu would be cut off.
 */
export function QuickEntryOptions({ label, options, activeIdx, empty, onHover, onPick }: QuickEntryOptionsProps) {
  return (
    <div role="listbox" aria-label={label} className="max-h-48 overflow-y-auto border-b border-border/40 py-1">
      {options.map((option, idx) => (
          <button
            key={option.id}
            type="button"
            role="option"
            disabled={option.disabled}
            aria-selected={Boolean(option.checked)}
            className={cn(
              "flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12.5px] hover:bg-secondary/50 disabled:pointer-events-none disabled:opacity-45",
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
      ))}
      {!options.length && empty ? (
        <p className="px-3 py-2 text-[12px] text-muted-foreground">{empty}</p>
      ) : null}
    </div>
  );
}
