import { FileSymlink } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { FileIcon } from "@/features/files/FileIcon";
import { cn } from "@/lib/utils";
import { GitRowActions } from "./GitRowActions";
import { StatusMark } from "./StatusMark";
import { fileParts, statusLetter, type GitFile } from "./types";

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
  /** `keep`: in a tab that stays, not only to be looked at. */
  onOpen: (keep: boolean) => void;
  onOpenFile: () => void;
}) {
  const letter = statusLetter(file.code);
  const { dir, name } = fileParts(file.path);

  return (
    <div
      className="group/row relative flex min-w-0 items-center gap-1.5 py-1.5 pr-3 pointer-coarse:py-0 hover:bg-hover"
      style={{ paddingLeft: 12 + depth * 12 }}
    >
      <button
        type="button"
        className="flex min-w-0 flex-1 cursor-pointer pointer-coarse:min-h-11 items-center gap-1.5 text-left text-xs leading-tight focus-visible:outline-none"
        title={file.oldPath ? `${file.oldPath} → ${file.path}` : file.path}
        onClick={(e) => onOpen(e.metaKey)}
        onDoubleClick={() => onOpen(true)}
      >
        <FileIcon path={file.path} />
        <span className={cn("truncate text-foreground", letter === "D" && "line-through decoration-muted-foreground/60")}>
          {name}
        </span>
        {showDir && dir ? <span className="min-w-0 truncate text-muted-foreground">{dir}</span> : null}
      </button>
      <GitRowActions action={action} disabled={!!busy} subject="file" onToggle={onToggle} onDiscard={onDiscard}>
        {letter !== "D" ? (
          <IconButton label="Open file" disabled={!!busy} onClick={onOpenFile}>
            <FileSymlink />
          </IconButton>
        ) : null}
      </GitRowActions>
      <StatusMark letter={letter} spinning={busy === `file:${file.path}` || busy === `discard:${file.path}`} />
    </div>
  );
}
