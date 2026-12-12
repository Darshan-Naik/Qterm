import { ArrowLeft, ChevronLeft, ChevronRight, MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import { PRFileDiff } from "./PRFileDiff";
import type { PRAct, PullRequestDetail } from "./types";

/** The changed files; one opens as its diff with threads in place. */
export function PRFiles({
  path,
  pr,
  act,
  selected,
  onSelect,
}: {
  path: string;
  pr: PullRequestDetail;
  act: PRAct;
  selected: string | null;
  onSelect: (file: string | null) => void;
}) {
  const index = selected ? pr.files.findIndex((f) => f.path === selected) : -1;
  const step = (delta: number) => {
    const next = pr.files[index + delta];
    if (next) onSelect(next.path);
  };

  if (selected) {
    const open = pr.threads.filter((t) => t.path === selected && !t.resolved).length;
    return (
      <div
        className="flex flex-col gap-2"
        onKeyDown={(e) => {
          if ((e.target as HTMLElement).closest("textarea,input")) return;
          if (e.key === "[") step(-1);
          if (e.key === "]") step(1);
        }}
      >
        <div className="sticky top-0 z-10 -mx-4 -mt-3 flex items-center gap-1 border-b border-border/60 bg-background px-3 py-1.5">
          <WithTooltip label="All files">
            <Button size="icon" variant="ghost" className="size-7" aria-label="All files" onClick={() => onSelect(null)}>
              <ArrowLeft className="size-3.5" />
            </Button>
          </WithTooltip>
          <span className="min-w-0 flex-1 truncate font-mono text-[11.5px]" title={selected}>
            {selected}
          </span>
          {open > 0 ? (
            <span className="inline-flex shrink-0 items-center gap-1 text-[10.5px] text-status-waiting">
              <MessageSquare className="size-3" />
              {open}
            </span>
          ) : null}
          <span className="shrink-0 text-[10.5px] tabular-nums text-muted-foreground">
            {index + 1}/{pr.files.length}
          </span>
          <WithTooltip label="Previous file ([)">
            <Button size="icon" variant="ghost" className="size-7" aria-label="Previous file" disabled={index <= 0} onClick={() => step(-1)}>
              <ChevronLeft className="size-3.5" />
            </Button>
          </WithTooltip>
          <WithTooltip label="Next file (])">
            <Button
              size="icon"
              variant="ghost"
              className="size-7"
              aria-label="Next file"
              disabled={index < 0 || index >= pr.files.length - 1}
              onClick={() => step(1)}
            >
              <ChevronRight className="size-3.5" />
            </Button>
          </WithTooltip>
        </div>
        <PRFileDiff path={path} pr={pr} filePath={selected} act={act} />
      </div>
    );
  }

  if (pr.files.length === 0) {
    return <p className="py-8 text-center text-xs text-muted-foreground">No files changed.</p>;
  }

  return (
    <div className="flex flex-col">
      {pr.files.map((f) => {
        const threads = pr.threads.filter((t) => t.path === f.path);
        const open = threads.filter((t) => !t.resolved).length;
        return (
          <button
            key={f.path}
            type="button"
            onClick={() => onSelect(f.path)}
            className="flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12px] hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
          >
            <span className="min-w-0 flex-1 truncate font-mono" title={f.path}>
              {f.path}
            </span>
            {threads.length > 0 ? (
              <span
                className={
                  open > 0
                    ? "inline-flex items-center gap-1 text-[10.5px] text-status-waiting"
                    : "inline-flex items-center gap-1 text-[10.5px] text-muted-foreground"
                }
              >
                <MessageSquare className="size-3" />
                {open || threads.length}
              </span>
            ) : null}
            <span className="tabular-nums text-status-success">+{f.additions}</span>
            <span className="tabular-nums text-status-error">−{f.deletions}</span>
          </button>
        );
      })}
    </div>
  );
}
