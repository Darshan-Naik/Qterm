import { ChevronRight } from "lucide-react";
import { getFolderIcon } from "@/features/files/fileIcons";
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
  const { Icon, className: iconClass } = getFolderIcon(open);
  return (
    <div
      className="group/row relative flex min-w-0 items-center gap-1.5 py-1.5 pr-3 hover:bg-accent/60"
      style={{ paddingLeft: 12 + depth * 12 }}
    >
      <button
        type="button"
        aria-expanded={open}
        title={path}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left text-[12px] leading-tight focus-visible:outline-none"
        onClick={onToggleOpen}
      >
        <ChevronRight className={cn("-ml-1 size-3 shrink-0 text-muted-foreground transition-transform", open && "rotate-90")} />
        <Icon className={cn("size-3.5 shrink-0", iconClass)} />
        <span className="truncate text-foreground">{name}</span>
      </button>
      <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">{count}</span>
      <GitRowActions
        action={action}
        spinning={busy === `folder:${path}`}
        disabled={!!busy}
        subject="folder"
        onToggle={onToggle}
        onDiscard={onDiscard}
      />
    </div>
  );
}
