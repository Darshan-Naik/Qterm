import {
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu";
import { splitCheckoutId } from "@/lib/checkout";
import { cn } from "@/lib/utils";
import { useQueryWhen } from "@/queries/useQueryWhen";
import { FsReadDir } from "../../../wailsjs/go/main/App";
import { FileIcon } from "./FileIcon";
import { FolderIcon } from "./FolderIcon";
import { openFileViewer } from "./open";
import { TRAIL_MENU } from "./TrailPart";
import type { DirEntry } from "./types";

/** What a folder holds, as menu items: read as the menu opens, one folder at a time. */
export function TrailFolder({ checkout, folder, current }: { checkout: string; folder: string; current: string }) {
  const { data } = useQueryWhen<DirEntry[]>(["trail-folder", checkout, folder], {
    fetcher: async () => ((await FsReadDir(checkout, folder)) ?? []) as DirEntry[],
    staleTime: 0,
    persist: false,
  });
  const { projectId, worktree } = splitCheckoutId(checkout);
  if (data === undefined) {
    return <div className="px-2 py-1.5 text-meta text-muted-foreground">Loading…</div>;
  }
  if (data.length === 0) {
    return <div className="px-2 py-1.5 text-meta text-muted-foreground">Empty folder</div>;
  }
  return data.map((entry) =>
    entry.kind === "dir" ? (
      <DropdownMenuSub key={entry.path}>
        <DropdownMenuSubTrigger className={cn(entry.ignored && "opacity-60")}>
          <FolderIcon path={entry.path} open={false} />
          <span className="truncate">{entry.name}</span>
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent className={TRAIL_MENU}>
          <TrailFolder checkout={checkout} folder={entry.path} current={current} />
        </DropdownMenuSubContent>
      </DropdownMenuSub>
    ) : (
      <DropdownMenuItem
        key={entry.path}
        onSelect={() => openFileViewer({ projectId, repoPath: worktree || undefined, path: entry.path, preview: true })}
        className={cn(entry.ignored && "opacity-60", entry.path === current && "font-medium text-primary")}
      >
        <FileIcon path={entry.path} />
        <span className="truncate">{entry.name}</span>
      </DropdownMenuItem>
    ),
  );
}
