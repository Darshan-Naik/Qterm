import { ChevronDown, GitCommitHorizontal } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatTime } from "@/lib/formatTime";
import type { ReviewCommit } from "./useReviewData";

/** Picks the commit a commit-scoped review shows, from the branch's commits. */
export function ReviewCommitPicker({
  commits,
  hash,
  onPick,
}: {
  commits: ReviewCommit[];
  hash: string;
  onPick: (hash: string) => void;
}) {
  const picked = commits.find((c) => c.hash === hash);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="flex h-6 max-w-[16rem] cursor-pointer items-center gap-1 rounded-md px-1.5 text-[11px] text-foreground hover:bg-accent"
        >
          <GitCommitHorizontal className="size-3 shrink-0 text-muted-foreground" />
          <span className="truncate">
            {picked ? picked.subject : hash ? hash.slice(0, 7) : "Pick a commit"}
          </span>
          <ChevronDown className="size-3 shrink-0 text-muted-foreground" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80 w-80 overflow-y-auto">
        {commits.length === 0 ? (
          <p className="px-2 py-2 text-[12px] text-muted-foreground">No commits on this branch</p>
        ) : (
          commits.map((c) => (
            <DropdownMenuItem key={c.hash} onSelect={() => onPick(c.hash)}>
              <span className="flex min-w-0 flex-col">
                <span className="truncate">{c.subject}</span>
                <span className="truncate text-[10.5px] text-muted-foreground">
                  {c.hash.slice(0, 7)} · {c.author} · {formatTime(c.ts)}
                </span>
              </span>
            </DropdownMenuItem>
          ))
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
