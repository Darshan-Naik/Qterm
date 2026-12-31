import { Maximize, Minus, Plus } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";

/** How big a picture is and how far it is zoomed, for the bar above it. */
export function ZoomControls({
  size,
  percent,
  onOut,
  onIn,
  onActual,
  onFit,
}: {
  size: string;
  percent: number;
  onOut: () => void;
  onIn: () => void;
  onActual: () => void;
  onFit: () => void;
}) {
  return (
    <div className="flex items-center gap-0.5 text-meta text-muted-foreground">
      <span className="pr-1.5 font-mono tabular-nums">{size}</span>
      <IconButton label="Zoom out (-)" onClick={onOut}>
        <Minus />
      </IconButton>
      <button
        type="button"
        title="Actual size"
        onClick={onActual}
        className="inline-flex h-6 w-11 cursor-pointer items-center justify-center rounded-md font-mono tabular-nums transition-colors hover:bg-hover hover:text-foreground focus-ring"
      >
        {percent}%
      </button>
      <IconButton label="Zoom in (+)" onClick={onIn}>
        <Plus />
      </IconButton>
      <IconButton label="Fit (0)" onClick={onFit}>
        <Maximize />
      </IconButton>
    </div>
  );
}
