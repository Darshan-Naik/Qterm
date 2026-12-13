import { FileSymlink } from "lucide-react";
import { getFileIcon } from "@/features/files/fileIcons";
import { openFileViewer } from "@/features/files/open";
import { cn } from "@/lib/utils";
import { uiStore } from "@/store/ui";
import { GitIconButton } from "./GitIconButton";
import { GitRowActions } from "./GitRowActions";
import { gitWorkingPath, resolveGitTarget } from "./gitScope";
import { fileParts, statusLetter, statusTone, type GitFile } from "./types";

export function GitFileRow({
  file,
  depth,
  showDir,
  action,
  busy,
  onToggle,
  onDiscard,
  onOpen,
  onOpenFile,
}: {
  file: GitFile;
  /** Tree depth; 0 in the flat list. */
  depth: number;
  showDir: boolean;
  action: "stage" | "unstage";
  busy: string | null;
  onToggle: () => void;
  onDiscard: () => void;
  onOpen: () => void;
  onOpenFile?: () => void;
}) {
  const letter = statusLetter(file.code);
  const { dir, name } = fileParts(file.path);
  const { Icon, className: iconClass } = getFileIcon(file.path);
  const spinning = busy === `file:${file.path}` || busy === `discard:${file.path}`;
  const canOpenFile = letter !== "D";

  const handleOpenFile = () => {
    if (onOpenFile) {
      onOpenFile();
      return;
    }
    const state = uiStore.get();
    const target = state.gitPanel ?? resolveGitTarget();
    if (!target) return;
    const sessionId =
      target.paneId && /^(?:open-)?session:/.test(target.paneId)
        ? target.paneId.replace(/^(?:open-)?session:/, "")
        : state.focusedSessionId;
    const repoPath = gitWorkingPath(target.projectId, sessionId) ?? undefined;
    openFileViewer({ projectId: target.projectId, repoPath, path: file.path });
  };

  return (
    <div
      className="group/row relative flex min-w-0 items-center gap-1.5 py-1.5 pr-3 hover:bg-accent/60"
      style={{ paddingLeft: 12 + depth * 12 }}
    >
      <button
        type="button"
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left text-[12px] leading-tight focus-visible:outline-none"
        title={file.oldPath ? `${file.oldPath} → ${file.path}` : file.path}
        onClick={onOpen}
      >
        <Icon className={cn("size-3.5 shrink-0", iconClass)} />
        <span className={cn("truncate text-foreground", letter === "D" && "line-through decoration-muted-foreground/60")}>
          {name}
        </span>
        {showDir && dir ? <span className="min-w-0 truncate text-muted-foreground">{dir}</span> : null}
      </button>
      <span className={cn("w-4 shrink-0 text-center font-mono text-[11px] font-medium", statusTone(letter))}>
        {letter}
      </span>
      {canOpenFile && !spinning ? (
        <div className="pointer-events-none absolute inset-y-0 right-[54px] z-10 flex items-center bg-gradient-to-l from-accent from-60% to-transparent pl-4 opacity-0 group-hover/row:pointer-events-auto group-hover/row:opacity-100 group-focus-within/row:pointer-events-auto group-focus-within/row:opacity-100">
          <GitIconButton label="Open file" disabled={!!busy} onClick={handleOpenFile}>
            <FileSymlink className="size-3.5" />
          </GitIconButton>
        </div>
      ) : null}
      <GitRowActions
        action={action}
        spinning={spinning}
        disabled={!!busy}
        subject="file"
        onToggle={onToggle}
        onDiscard={onDiscard}
      />
    </div>
  );
}
