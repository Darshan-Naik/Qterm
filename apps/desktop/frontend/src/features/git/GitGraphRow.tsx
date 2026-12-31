import { memo } from "react";
import { ChevronRight } from "lucide-react";
import { formatTime } from "@/lib/formatTime";
import { cn } from "@/lib/utils";
import { GitCommitMenu } from "./GitCommitMenu";
import { GitGraphLanes } from "./GitGraphLanes";
import type { GraphRow } from "./graphLayout";

export const GRAPH_ROW_HEIGHT = 40;

const REF_TONE: Record<string, string> = {
  local: "bg-status-running/15 text-status-running",
  remote: "bg-muted text-muted-foreground",
  tag: "bg-status-waiting/15 text-status-waiting",
  head: "bg-primary/15 text-foreground",
};

export const GitGraphRow = memo(function GitGraphRow({
  path,
  row,
  isHead,
  canUndo,
  open,
  selected,
  onToggle,
}: {
  path: string;
  row: GraphRow;
  isHead: boolean;
  canUndo: boolean;
  open: boolean;
  selected: boolean;
  onToggle: (hash: string) => void;
}) {
  const c = row.commit;
  return (
    <li data-commit={c.hash}>
      <GitCommitMenu path={path} commit={c} isHead={isHead} canUndo={canUndo}>
        <button
          type="button"
          aria-expanded={open}
          className={cn(
            "flex w-full min-w-0 cursor-pointer items-center rounded-md pr-1.5 text-left hover:bg-hover focus-visible:outline-none",
            selected && "group-focus-within/list:bg-accent/70"
          )}
          style={{ height: GRAPH_ROW_HEIGHT }}
          onClick={() => onToggle(c.hash)}
        >
          <GitGraphLanes row={row} height={GRAPH_ROW_HEIGHT} head={isHead} />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5 overflow-hidden pl-1.5">
            <span className={cn("truncate text-xs", isHead && "font-medium")}>{c.subject || "(no subject)"}</span>
            <span className="flex min-w-0 items-center gap-1.5 overflow-hidden text-meta text-muted-foreground">
              <span className="shrink-0 font-mono">{c.shortHash}</span>
              <span className="min-w-0 truncate">{c.author}</span>
              <span className="shrink-0">{formatTime(c.ts)}</span>
              {c.refs.slice(0, 2).map((r) => (
                <span
                  key={`${r.kind}:${r.name}`}
                  title={r.name}
                  className={cn("min-w-0 max-w-24 truncate rounded px-1 py-px", REF_TONE[r.kind] ?? REF_TONE.remote)}
                >
                  {r.name}
                </span>
              ))}
              {c.refs.length > 2 ? (
                <span
                  title={c.refs.slice(2).map((r) => r.name).join(", ")}
                  className="shrink-0 rounded bg-muted px-1 py-px text-micro text-muted-foreground"
                >
                  +{c.refs.length - 2}
                </span>
              ) : null}
            </span>
          </span>
          <ChevronRight
            className={cn("size-3 shrink-0 text-muted-foreground transition-transform", open && "rotate-90")}
          />
        </button>
      </GitCommitMenu>
    </li>
  );
});
