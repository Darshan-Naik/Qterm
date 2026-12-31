import { useState, type ReactNode } from "react";
import { AnimatePresence } from "motion/react";
import { Copy, ExternalLink, FolderOpen, History } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { OpenInFinder } from "../../../../wailsjs/go/main/App";
import { copyFilePath, revealFile } from "../fileActions";
import { FileHistoryDialog } from "../FileHistoryButton";
import type { FileGitTarget } from "../fileGitTarget";

/** The bar above a file that isn't text: where it is, what can be done with it, and the view's own controls. */
export function ViewerToolbar({
  path,
  absPath,
  gitTarget,
  children,
}: {
  path: string;
  absPath: string;
  gitTarget: FileGitTarget | null;
  children?: ReactNode;
}) {
  const [historyOpen, setHistoryOpen] = useState(false);
  return (
    <div className="flex h-8 shrink-0 items-center gap-2 border-b border-border/60 bg-panel pl-3 pr-2">
      <span className="min-w-0 flex-1 truncate font-mono text-meta text-muted-foreground" data-truncate-title={path}>
        {path}
      </span>
      {children}
      <div className="flex shrink-0 items-center gap-0.5">
        {gitTarget ? (
          <IconButton label="File history" onClick={() => setHistoryOpen(true)}>
            <History />
          </IconButton>
        ) : null}
        <IconButton label="Copy path" onClick={() => copyFilePath(absPath)}>
          <Copy />
        </IconButton>
        <IconButton label="Reveal in Finder" onClick={() => revealFile(absPath)}>
          <FolderOpen />
        </IconButton>
        <IconButton label="Open in default app" onClick={() => void OpenInFinder(absPath)}>
          <ExternalLink />
        </IconButton>
      </div>
      <AnimatePresence>
        {historyOpen && gitTarget ? (
          <FileHistoryDialog
            open
            onOpenChange={setHistoryOpen}
            projectId={gitTarget.projectId}
            repoPath={gitTarget.repoPath}
            path={gitTarget.relPath}
          />
        ) : null}
      </AnimatePresence>
    </div>
  );
}
