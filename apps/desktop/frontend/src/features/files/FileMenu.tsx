import type { ReactNode } from "react";
import { Copy, ExternalLink, History, UserRound } from "lucide-react";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { dismissExclusiveMenus } from "@/hooks/useExclusiveMenu";
import { copyFilePath, revealFile } from "./fileActions";
import { toggleLineBlame, useLineBlameEnabled } from "./fileBlamePref";
import type { FileGitTarget } from "./fileGitTarget";

/** The right-click menu of the bar above a file. */
export function FileMenu({
  absPath,
  path,
  gitTarget,
  onHistory,
  children,
}: {
  absPath: string;
  path: string;
  gitTarget: FileGitTarget | null;
  onHistory: () => void;
  children: ReactNode;
}) {
  const blameOn = useLineBlameEnabled();
  return (
    <ContextMenu onOpenChange={(open) => open && dismissExclusiveMenus()}>
      <ContextMenuTrigger asChild>
        <div>{children}</div>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-48" onCloseAutoFocus={(e) => e.preventDefault()}>
        {gitTarget ? (
          <>
            <ContextMenuItem onSelect={toggleLineBlame}>
              <UserRound className="size-3.5 opacity-70" />
              {blameOn ? "Hide blame" : "Show blame"}
            </ContextMenuItem>
            <ContextMenuItem onSelect={onHistory}>
              <History className="size-3.5 opacity-70" />
              File history
            </ContextMenuItem>
            <ContextMenuSeparator />
          </>
        ) : null}
        <ContextMenuItem onSelect={() => revealFile(absPath)}>
          <ExternalLink className="size-3.5 opacity-70" />
          Reveal in Finder
        </ContextMenuItem>
        <ContextMenuItem onSelect={() => copyFilePath(absPath)}>
          <Copy className="size-3.5 opacity-70" />
          Copy path
        </ContextMenuItem>
        <ContextMenuItem onSelect={() => copyFilePath(gitTarget?.relPath || path, true)}>
          <Copy className="size-3.5 opacity-70" />
          Copy relative path
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}
