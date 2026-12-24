import { Check, ChevronDown, GitBranch } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { GitWorktree } from "@/features/git/types";
import { cn } from "@/lib/utils";
import { NEW_CHAT_CHIP_CLASS } from "./chipClass";

type NewChatWorktreePickerProps = {
  /** The branch checked out where it will run. */
  branch: string;
  worktrees: GitWorktree[];
  /** "" is the project's own folder. */
  value: string;
  onPick: (path: string) => void;
};

/** The branch it runs on; with worktrees around, a choice of which. */
export function NewChatWorktreePicker({ branch, worktrees, value, onPick }: NewChatWorktreePickerProps) {
  const name = <span className="truncate">{branch || "Project folder"}</span>;
  if (worktrees.length === 0) {
    return branch ? (
      <span className="inline-flex h-7 max-w-[12rem] items-center gap-1.5 px-2 text-[12.5px] text-muted-foreground">
        <GitBranch className="size-3.5 shrink-0" />
        {name}
      </span>
    ) : null;
  }
  const rows = [
    { path: "", label: "Project folder" },
    ...worktrees.map((w) => ({ path: w.path, label: w.branch || w.path.split("/").pop() || w.path })),
  ];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label="Worktree" className={cn(NEW_CHAT_CHIP_CLASS, "max-w-[14rem]")}>
        <GitBranch className="size-3.5 shrink-0" />
        {name}
        <ChevronDown className="size-3 shrink-0" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side="top" className="max-h-96 w-60 overflow-y-auto">
        {rows.map(({ path, label }) => (
          <DropdownMenuItem key={path} onSelect={() => onPick(path)} title={path || undefined} className="gap-2">
            <span className="min-w-0 flex-1 truncate">{label}</span>
            {path === value ? <Check className="size-3.5 shrink-0 text-primary" /> : null}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
