import { ChevronDown, ChevronUp, Minus, Plus } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";

/** Which page of a PDF is in view and how far it is zoomed, for the bar above it. */
export function PdfControls({
  page,
  count,
  percent,
  onPage,
  onOut,
  onIn,
  onFit,
}: {
  page: number;
  count: number;
  percent: number;
  onPage: (page: number) => void;
  onOut: () => void;
  onIn: () => void;
  onFit: () => void;
}) {
  return (
    <div className="flex items-center gap-0.5 text-meta text-muted-foreground">
      <IconButton label="Previous page (PgUp)" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        <ChevronUp />
      </IconButton>
      <span className="px-1 font-mono tabular-nums">
        {page} / {count}
      </span>
      <IconButton label="Next page (PgDn)" disabled={page >= count} onClick={() => onPage(page + 1)}>
        <ChevronDown />
      </IconButton>
      <span aria-hidden className="mx-1 h-3.5 w-px bg-border/60" />
      <IconButton label="Zoom out (-)" onClick={onOut}>
        <Minus />
      </IconButton>
      <button
        type="button"
        title="Fit width (0)"
        onClick={onFit}
        className="inline-flex h-6 w-11 cursor-pointer items-center justify-center rounded-md font-mono tabular-nums transition-colors hover:bg-hover hover:text-foreground focus-ring"
      >
        {percent}%
      </button>
      <IconButton label="Zoom in (+)" onClick={onIn}>
        <Plus />
      </IconButton>
    </div>
  );
}
