import { useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { WithTooltip } from "@/components/ui/tooltip";
import { fuzzyFilter } from "@/lib/fuzzy";
import { useGitBranchSet } from "@/queries";

const shortBranch = (ref: string | null) => (ref ?? "").replace(/^origin\//, "");

/** Picks the branch the review compares against. */
export function ReviewBasePicker({
  path,
  base,
  onPick,
}: {
  path: string;
  base: string | null;
  onPick: (branch: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const set = useGitBranchSet(path, open).data;
  const branches = useMemo(() => [...(set?.local ?? []), ...(set?.remote ?? [])], [set]);
  const shown = useMemo(() => fuzzyFilter(query, branches, (b) => b).slice(0, 200), [query, branches]);

  return (
    <DropdownMenu
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery("");
      }}
    >
      <WithTooltip label="Compare against">
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="flex h-6 max-w-[12rem] cursor-pointer items-center gap-1 rounded-md px-1.5 text-[11px] text-foreground hover:bg-accent"
          >
            <span className="truncate">{shortBranch(base) || "base"}</span>
            <ChevronDown className="size-3 shrink-0 text-muted-foreground" />
          </button>
        </DropdownMenuTrigger>
      </WithTooltip>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel>Compare against</DropdownMenuLabel>
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            // Typing goes to the input, not the menu's type-ahead.
            if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "Escape") e.stopPropagation();
            if (e.key === "Enter" && shown[0]) {
              onPick(shown[0]);
              setOpen(false);
            }
          }}
          placeholder="Find a branch"
          aria-label="Find a branch"
          className="mx-1 mb-1 h-7 w-[calc(100%-0.5rem)] rounded-md bg-secondary/70 px-2 text-[12px] outline-none placeholder:text-muted-foreground"
        />
        <div className="max-h-72 overflow-y-auto">
          {shown.length === 0 ? (
            <p className="px-2 py-2 text-[12px] text-muted-foreground">{set ? "No matching branches" : "Loading…"}</p>
          ) : (
            shown.map((b) => (
              <DropdownMenuItem key={b} onSelect={() => onPick(b)}>
                <span className="truncate">{b}</span>
              </DropdownMenuItem>
            ))
          )}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
