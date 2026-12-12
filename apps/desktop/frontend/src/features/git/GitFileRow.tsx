import { getFileIcon } from "@/features/files/fileIcons";
import { cn } from "@/lib/utils";
import { GitRowActions } from "./GitRowActions";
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
}) {
  const letter = statusLetter(file.code);
  const { dir, name } = fileParts(file.path);
  const { Icon, className: iconClass } = getFileIcon(file.path);
  const spinning = busy === `file:${file.path}` || busy === `discard:${file.path}`;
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
      <span className={cn("w-4 shrink-0 text-center font-mono text-[11px] font-medium", statusTone(letter))}>{letter}</span>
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
