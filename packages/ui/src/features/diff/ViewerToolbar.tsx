import { useState, type ReactNode } from "react";
import { AnimatePresence } from "motion/react";
import { Copy, ExternalLink, History } from "lucide-react";
import { toast } from "sonner";
import { IconButton } from "@/components/ui/icon-button";
import { FileHistoryDialog } from "@/features/files/FileHistoryButton";
import { FsReveal } from "../../../wailsjs/go/main/App";

/**
 * The slim bar over a file or diff viewer: path and quiet file utilities on the
 * left, viewer-specific controls on the right. The tab already names the file,
 * so only its folder stands here (or the full path when at the root).
 */
export function ViewerToolbar({
  projectId,
  repoPath,
  effectivePath,
  path,
  showHistory = false,
  children,
}: {
  projectId: string;
  repoPath?: string;
  effectivePath: string;
  path: string;
  showHistory?: boolean;
  children?: ReactNode;
}) {
  const [historyOpen, setHistoryOpen] = useState(false);
  const slash = path.lastIndexOf("/");
  const dir = slash >= 0 ? path.slice(0, slash + 1) : path;
  const absPath = path.startsWith("/") ? path : effectivePath ? `${effectivePath}/${path}` : path;

  const copyPath = () => {
    void navigator.clipboard
      ?.writeText(path)
      .then(() => toast.success("Path copied"))
      .catch(() => undefined);
  };

  const reveal = () => {
    void FsReveal(projectId && !repoPath ? projectId : "", projectId && !repoPath ? path : absPath);
  };

  return (
    <div className="flex h-8 pointer-coarse:h-11 shrink-0 items-center justify-between gap-2 border-b border-border/60 bg-sidebar/40 px-3 text-xs">
      <div className="group/path relative flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
        <span className="flex min-w-0 items-baseline overflow-hidden font-mono text-meta" title={path}>
          <span className="min-w-0 truncate text-muted-foreground">{dir}</span>
        </span>
        <div className="pointer-events-none flex shrink-0 items-center gap-0.5 rounded-md border border-border/50 bg-popover px-0.5 opacity-0 shadow-menu transition-opacity focus-within:pointer-events-auto focus-within:opacity-100 group-hover/path:pointer-events-auto group-hover/path:opacity-100 pointer-coarse:pointer-events-auto pointer-coarse:border-0 pointer-coarse:bg-transparent pointer-coarse:opacity-100 pointer-coarse:shadow-none">
          <IconButton size="sm" label="Copy path" onClick={copyPath}>
            <Copy />
          </IconButton>
          <IconButton size="sm" label="Reveal in Finder" onClick={reveal}>
            <ExternalLink />
          </IconButton>
          {showHistory && effectivePath ? (
            <IconButton size="sm" label="File history" onClick={() => setHistoryOpen(true)}>
              <History />
            </IconButton>
          ) : null}
        </div>
      </div>
      {children ? <div className="flex shrink-0 items-center gap-1">{children}</div> : null}
      <AnimatePresence>
        {showHistory && effectivePath && historyOpen ? (
          <FileHistoryDialog
            open={historyOpen}
            onOpenChange={setHistoryOpen}
            projectId={projectId}
            repoPath={effectivePath}
            path={path}
          />
        ) : null}
      </AnimatePresence>
    </div>
  );
}
