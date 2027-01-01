import { ChevronRight, Loader2 } from "lucide-react";
import { FolderIcon } from "@/features/files/FolderIcon";
import { cn } from "@/lib/utils";
import { GitRowActions } from "./GitRowActions";

export function GitFolderRow({
  name,
  path,
  count,
  depth,
  open,
  action,
  busy,
  onToggleOpen,
  onToggle,
  onDiscard,
}: {
  name: string;
  path: string;
  count: number;
  depth: number;
  open: boolean;
  action: "stage" | "unstage";
  busy: string | null;
  onToggleOpen: () => void;
  onToggle: () => void;
  onDiscard: () => void;
}) {
  return (
    <div
      className="group/row relative flex min-w-0 items-center gap-1.5 py-1.5 pr-3 pointer-coarse:py-0 hover:bg-hover"
      style={{ paddingLeft: 12 + depth * 12 }}
    >
      <button
        type="button"
        aria-expanded={open}
        title={path}
        className="flex min-w-0 flex-1 cursor-pointer pointer-coarse:min-h-11 items-center gap-1.5 text-left text-xs leading-tight focus-visible:outline-none"
        onClick={onToggleOpen}
      >
        <ChevronRight className={cn("-ml-1 size-3 shrink-0 text-muted-foreground transition-transform", open && "rotate-90")} />
        <FolderIcon path={path} open={open} />
        <span className="truncate text-foreground">{name}</span>
      </button>
      <GitRowActions action={action} disabled={!!busy} subject="folder" onToggle={onToggle} onDiscard={onDiscard} />
      {busy === `folder:${path}` ? (
        <Loader2 className="w-4 shrink-0 animate-spin text-muted-foreground" size={14} />
      ) : (
        <span className="w-4 shrink-0 text-center text-micro tabular-nums text-muted-foreground">{count}</span>
      )}
    </div>
  );
}
