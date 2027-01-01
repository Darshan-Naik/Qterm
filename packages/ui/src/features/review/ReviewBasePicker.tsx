import { useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DropdownMenuSearch } from "@/components/ui/menu-search";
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
            className="flex h-6 max-w-[12rem] cursor-pointer items-center gap-1 rounded-md px-1.5 text-meta text-foreground hover:bg-hover"
          >
            <span className="truncate">{shortBranch(base) || "base"}</span>
            <ChevronDown className="size-3 shrink-0 text-muted-foreground" />
          </button>
        </DropdownMenuTrigger>
      </WithTooltip>
      <DropdownMenuContent align="start" className="flex max-h-80 w-64 flex-col overflow-hidden">
        <DropdownMenuSearch
          value={query}
          onChange={setQuery}
          placeholder="Find a branch"
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing && shown[0]) {
              e.preventDefault();
              onPick(shown[0]);
              setOpen(false);
            }
          }}
        />
        <DropdownMenuLabel>Compare against</DropdownMenuLabel>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {shown.length === 0 ? (
            <p className="px-2 py-2 text-xs text-muted-foreground">{set ? "No matching branches" : "Loading…"}</p>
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
