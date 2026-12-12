import { memo, useMemo, useState } from "react";
import { ArrowUpRight, ChevronRight, CircleCheck, FileDiff } from "lucide-react";
import { WithTooltip } from "@/components/ui/tooltip";
import { DiffRow, type DiffFile } from "@/features/diff";
import { cn } from "@/lib/utils";
import { foldRows } from "./foldRows";
import { ReviewFoldBar } from "./ReviewFoldBar";

const STATUS_TAG: Partial<Record<DiffFile["status"], string>> = {
  added: "Added",
  deleted: "Deleted",
  renamed: "Renamed",
};

const DIFF_CHUNK_SIZE = 50;

const HEADER_BUTTON =
  "flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground";

/**
 * One file of the review: header, then its changed rows with unchanged runs
 * folded. Memoized so ticking or folding another file leaves this one alone.
 */
export const ReviewFile = memo(function ReviewFile({
  file,
  expanded,
  viewed,
  onToggleExpanded,
  onToggleViewed,
  onOpenFile,
  onOpenDiff,
}: {
  file: DiffFile;
  expanded: boolean;
  viewed: boolean;
  onToggleExpanded: (path: string) => void;
  onToggleViewed: (path: string) => void;
  onOpenFile: (path: string) => void;
  onOpenDiff: (file: DiffFile) => void;
}) {
  const [unfolded, setUnfolded] = useState<ReadonlySet<number>>(() => new Set());
  const blocks = useMemo(() => (expanded ? foldRows(file.lines, unfolded) : []), [expanded, file.lines, unfolded]);
  const slash = file.path.lastIndexOf("/");
  const name = slash >= 0 ? file.path.slice(slash + 1) : file.path;
  const dir = slash >= 0 ? file.path.slice(0, slash) : "";

  return (
    <div
      data-review-path={file.path}
      className={cn(
        "scroll-mt-0 border-b border-border/60 [content-visibility:auto]",
        expanded ? "[contain-intrinsic-size:auto_240px]" : "[contain-intrinsic-size:auto_34px]"
      )}
    >
      <div className="sticky top-0 z-10 flex items-center gap-1.5 border-b border-border/40 bg-background px-2 py-1.5">
        <button
          type="button"
          aria-expanded={expanded}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left"
          onClick={() => onToggleExpanded(file.path)}
        >
          <ChevronRight
            className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform", expanded && "rotate-90")}
          />
          <span className="min-w-0 truncate text-[12px]" title={file.oldPath ? `${file.oldPath} → ${file.path}` : file.path}>
            <span className={cn("font-medium", viewed && "text-muted-foreground")}>{name}</span>
            {file.oldPath ? (
              <span className="text-muted-foreground"> from {file.oldPath}</span>
            ) : dir ? (
              <span className="text-muted-foreground"> {dir}</span>
            ) : null}
          </span>
          {STATUS_TAG[file.status] ? (
            <span className="shrink-0 text-[10px] text-muted-foreground">{STATUS_TAG[file.status]}</span>
          ) : null}
        </button>
        {file.additions > 0 ? (
          <span className="shrink-0 text-[11px] tabular-nums text-emerald-500">+{file.additions}</span>
        ) : null}
        {file.deletions > 0 ? (
          <span className="shrink-0 text-[11px] tabular-nums text-rose-500">−{file.deletions}</span>
        ) : null}
        <WithTooltip label="Open diff">
          <button type="button" aria-label="Open diff" className={HEADER_BUTTON} onClick={() => onOpenDiff(file)}>
            <FileDiff className="size-3.5" />
          </button>
        </WithTooltip>
        {file.status !== "deleted" ? (
          <WithTooltip label="Open file">
            <button type="button" aria-label="Open file" className={HEADER_BUTTON} onClick={() => onOpenFile(file.path)}>
              <ArrowUpRight className="size-3.5" />
            </button>
          </WithTooltip>
        ) : null}
        <WithTooltip label={viewed ? "Mark as not viewed" : "Mark as viewed"}>
          <button
            type="button"
            aria-pressed={viewed}
            aria-label="Viewed"
            className={cn(HEADER_BUTTON, viewed && "text-primary hover:text-primary")}
            onClick={() => onToggleViewed(file.path)}
          >
            <CircleCheck className="size-3.5" />
          </button>
        </WithTooltip>
      </div>
      {expanded ? (
        file.binary ? (
          <p className="px-3 py-3 text-[11px] text-muted-foreground">Binary file not shown</p>
        ) : file.lines.length === 0 ? (
          <p className="px-3 py-3 text-[11px] text-muted-foreground">No content changes</p>
        ) : (
          <div className="overflow-x-auto pb-1">
            {blocks.map((block) => {
              if (block.kind === "fold") {
                return (
                  <ReviewFoldBar
                    key={`fold-${block.id}`}
                    count={block.to - block.from + 1}
                    onOpen={() => setUnfolded((cur) => new Set(cur).add(block.id))}
                  />
                );
              }
              const chunks = [];
              for (let start = block.from; start <= block.to; start += DIFF_CHUNK_SIZE) {
                const end = Math.min(block.to, start + DIFF_CHUNK_SIZE - 1);
                const rows = [];
                for (let i = start; i <= end; i++) {
                  rows.push(<DiffRow key={i} line={file.lines[i]} />);
                }
                const estHeight = (end - start + 1) * 19;
                chunks.push(
                  <div
                    key={`chunk-${start}`}
                    className="[content-visibility:auto]"
                    style={{ containIntrinsicSize: `auto ${estHeight}px` }}
                  >
                    {rows}
                  </div>
                );
              }
              return <div key={`rows-${block.from}`}>{chunks}</div>;
            })}
          </div>
        )
      ) : null}
    </div>
  );
});
