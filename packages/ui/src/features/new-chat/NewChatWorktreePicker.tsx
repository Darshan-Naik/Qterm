import { Check, ChevronDown, GitBranch, Plus } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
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
  /** Offers a worktree made for it; absent where there can be none. */
  onNew?: () => void;
  /** That is what is picked. */
  isNew: boolean;
  className?: string;
};

/** The branch it runs on: one of the project's checkouts, or a worktree made on the way. */
export function NewChatWorktreePicker({
  branch,
  worktrees,
  value,
  onPick,
  onNew,
  isNew,
  className,
}: NewChatWorktreePickerProps) {
  if (worktrees.length === 0 && !onNew) {
    return branch ? (
      <span className={cn("inline-flex h-7 max-w-[12rem] items-center gap-1.5 px-2 text-sm text-muted-foreground", className)}>
        <GitBranch className="size-3.5 shrink-0" />
        <span className="truncate">{branch}</span>
      </span>
    ) : null;
  }
  const rows = [
    { path: "", label: worktrees.length > 0 ? "Project folder" : "Current checkout", hint: value ? "" : branch },
    ...worktrees.map((w) => ({ path: w.path, label: w.branch || w.path.split("/").pop() || w.path, hint: "" })),
  ];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label="Checkout" className={cn(NEW_CHAT_CHIP_CLASS, "max-w-[14rem]", className)}>
        <GitBranch className={cn("size-3.5 shrink-0", isNew && "text-primary")} />
        <span className={cn("truncate", isNew && "text-foreground")}>
          {isNew ? "New worktree" : branch || "Project folder"}
        </span>
        <ChevronDown className="size-3 shrink-0" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side="top" className="max-h-96 w-60 overflow-y-auto">
        {rows.map(({ path, label, hint }) => (
          <DropdownMenuItem key={path} onSelect={() => onPick(path)} title={path || undefined} className="gap-2">
            <span className="min-w-0 flex-1 truncate">{label}</span>
            {hint ? <span className="max-w-24 truncate text-meta text-muted-foreground">{hint}</span> : null}
            {!isNew && path === value ? <Check className="size-3.5 shrink-0 text-primary" /> : null}
          </DropdownMenuItem>
        ))}
        {onNew ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onNew} className="gap-2">
              <Plus className="size-3.5 shrink-0 opacity-70" />
              <span className="min-w-0 flex-1 truncate">New worktree</span>
              {isNew ? <Check className="size-3.5 shrink-0 text-primary" /> : null}
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
