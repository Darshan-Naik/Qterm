import {
  Archive,
  ArchiveRestore,
  FolderTree,
  GitBranch,
  GitPullRequest,
  History,
  Loader2,
  MoreHorizontal,
  RefreshCw,
} from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function GitOverflowMenu({
  branch,
  dirty,
  stashCount,
  busy,
  onSwitchBranch,
  onFetch,
  onStash,
  onPop,
  onOpenWorktrees,
  onOpenGraph,
  onOpenPullRequests,
}: {
  branch: string;
  dirty: boolean;
  stashCount: number;
  busy: string | null;
  onSwitchBranch: () => void;
  onFetch: () => void;
  onStash: () => void;
  onPop: () => void;
  onOpenWorktrees: () => void;
  onOpenGraph?: () => void;
  onOpenPullRequests?: () => void;
}) {
  const spinning = busy === "fetch" || busy === "stash" || busy === "stash-pop";

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <IconButton
          size="md"
          label="Git actions"
          disabled={!!busy}
          className="[&_svg]:size-3.5"
          onPointerDown={(e) => e.stopPropagation()}
        >
          {spinning ? <Loader2 className="animate-spin" /> : <MoreHorizontal />}
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="min-w-[12rem]"
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        <DropdownMenuItem disabled={!!busy} onClick={onSwitchBranch} shortcut={branch || undefined}>
          <GitBranch className="size-3.5" />
          Switch branch
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={!!busy} onClick={onFetch}>
          <RefreshCw className="size-3.5" />
          Fetch
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={!!busy || !dirty} onClick={onStash}>
          <Archive className="size-3.5" />
          Stash changes
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={!!busy || stashCount === 0}
          onClick={onPop}
          shortcut={stashCount > 0 ? String(stashCount) : undefined}
        >
          <ArchiveRestore className="size-3.5" />
          Pop latest stash
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={!!busy} onClick={onOpenWorktrees}>
          <FolderTree className="size-3.5" />
          Worktrees
        </DropdownMenuItem>
        {onOpenGraph ? (
          <DropdownMenuItem disabled={!!busy} onClick={onOpenGraph}>
            <History className="size-3.5" />
            History
          </DropdownMenuItem>
        ) : null}
        {onOpenPullRequests ? (
          <DropdownMenuItem disabled={!!busy} onClick={onOpenPullRequests}>
            <GitPullRequest className="size-3.5" />
            Pull requests
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
