import { useEffect, useRef } from "react";
import {
  ArrowUpRight,
  Circle,
  Loader2,
  MousePointer2,
  Pencil,
  Redo2,
  Slash,
  Square,
  Trash2,
  Type,
  Undo2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { IconButton } from "@/components/ui/icon-button";
import { cn } from "@/lib/utils";
import {
  SKETCH_COLORS,
  SKETCH_WIDTHS,
  type SketchShapeKind,
  type SketchTool,
} from "./sketchGeometry";

const SHAPE_TOOLS: { kind: SketchShapeKind; label: string; icon: typeof Square }[] = [
  { kind: "line", label: "Line", icon: Slash },
  { kind: "arrow", label: "Arrow", icon: ArrowUpRight },
  { kind: "rect", label: "Rectangle", icon: Square },
  { kind: "ellipse", label: "Ellipse", icon: Circle },
  { kind: "step", label: "Step", icon: Circle },
];

export type PageSketchBarProps = {
  tool: SketchTool;
  shapeTool: SketchShapeKind;
  color: string;
  width: number;
  hasShapes: boolean;
  canUndo: boolean;
  canRedo: boolean;
  adding: boolean;
  confirmDiscard: boolean;
  onSelectTool: (tool: SketchTool) => void;
  onSelectShapeTool: (kind: SketchShapeKind) => void;
  onSelectColor: (color: string) => void;
  onSelectWidth: (width: number) => void;
  onUndo: () => void;
  onRedo: () => void;
  onClear: () => void;
  onAdd: () => void;
  onRequestClose: () => void;
  onConfirmDiscard: () => void;
  onCancelDiscard: () => void;
};

/**
 * Docked annotation toolbar shown above or below the page view so native page
 * rendering never covers tool selection in element-pick mode.
 */
export function PageSketchBar({
  tool,
  shapeTool,
  color,
  width,
  hasShapes,
  canUndo,
  canRedo,
  adding,
  confirmDiscard,
  onSelectTool,
  onSelectShapeTool,
  onSelectColor,
  onSelectWidth,
  onUndo,
  onRedo,
  onClear,
  onAdd,
  onRequestClose,
  onConfirmDiscard,
  onCancelDiscard,
}: PageSketchBarProps) {
  const ShapeIcon = SHAPE_TOOLS.find((s) => s.kind === shapeTool)?.icon ?? Square;
  const isShapeTool = SHAPE_TOOLS.some((s) => s.kind === tool);
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const typing =
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLTextAreaElement ||
        (event.target instanceof HTMLElement && event.target.isContentEditable);
      if (event.key === "Escape" && !typing) {
        event.preventDefault();
        onRequestClose();
        return;
      }
      if (typing) return;
      if (event.key.toLowerCase() === "z" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        if (event.shiftKey) onRedo();
        else onUndo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onRequestClose, onUndo, onRedo]);

  if (confirmDiscard) {
    return (
      <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-border/60 bg-sidebar/40 px-2.5 text-xs">
        <span className="truncate text-muted-foreground">Discard your unsaved markings?</span>
        <div className="flex shrink-0 items-center gap-1">
          <Button size="sm" variant="ghost" onClick={onCancelDiscard}>
            Keep
          </Button>
          <Button size="sm" variant="destructive" onClick={onConfirmDiscard}>
            Discard
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={barRef}
      className="flex min-h-9 shrink-0 flex-wrap items-center gap-0.5 border-b border-border/60 bg-sidebar/40 px-2 py-1"
    >
      <IconButton label="Select an element to comment on" active={tool === "pick"} aria-pressed={tool === "pick"} onClick={() => onSelectTool("pick")}>
        <MousePointer2 />
      </IconButton>
      <IconButton label="Pen" active={tool === "pen"} aria-pressed={tool === "pen"} onClick={() => onSelectTool("pen")}>
        <Pencil />
      </IconButton>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <IconButton label="Shapes" active={isShapeTool}>
            <ShapeIcon />
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent side="bottom" align="start" className="w-36">
          {SHAPE_TOOLS.map(({ kind, label, icon: Icon }) => (
            <DropdownMenuItem
              key={kind}
              onSelect={() => {
                onSelectShapeTool(kind);
                onSelectTool(kind);
              }}
            >
              {kind === "step" ? (
                <span className="flex size-3.5 items-center justify-center rounded-full border border-current text-tiny font-semibold">
                  1
                </span>
              ) : (
                <Icon className="size-3.5" />
              )}
              {label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <IconButton label="Text" active={tool === "text"} aria-pressed={tool === "text"} onClick={() => onSelectTool("text")}>
        <Type />
      </IconButton>

      {tool !== "pick" ? (
        <>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <IconButton label="Color">
                <span className="size-3.5 rounded-full" style={{ background: `var(${color})` }} />
              </IconButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent side="bottom" align="center" className="flex w-auto min-w-0 gap-0.5 p-1">
              {SKETCH_COLORS.map((name) => (
                <DropdownMenuItem
                  key={name}
                  aria-label={name.slice(2).replace("status-", "")}
                  onSelect={() => onSelectColor(name)}
                  className={cn("justify-center p-1.5", color === name && "bg-accent")}
                >
                  <span className="size-3.5 rounded-full" style={{ background: `var(${name})` }} />
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          {tool !== "text" && tool !== "step" ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <IconButton label="Stroke width">
                  <span className="w-3.5 rounded-full bg-foreground/80" style={{ height: Math.max(1.5, width / 1.6) }} />
                </IconButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent side="bottom" align="center" className="flex w-auto min-w-0 gap-0.5 p-1">
                {SKETCH_WIDTHS.map((w) => (
                  <DropdownMenuItem
                    key={w}
                    aria-label={`Stroke ${w}px`}
                    onSelect={() => onSelectWidth(w)}
                    className={cn("h-7 w-8 justify-center p-0", width === w && "bg-accent")}
                  >
                    <span
                      className="w-4 rounded-full bg-foreground/80"
                      style={{ height: Math.max(1.5, w / 1.6) }}
                    />
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </>
      ) : (
        <span className="ml-1 truncate text-meta text-muted-foreground">
          Click an element or pick a draw tool
        </span>
      )}

      <span className="flex-1" />

      {hasShapes || canUndo || canRedo ? (
        <>
          <span className="mx-0.5 h-4 w-px bg-border" />
          <IconButton label="Undo" disabled={!canUndo} onClick={onUndo}>
            <Undo2 />
          </IconButton>
          <IconButton label="Redo" disabled={!canRedo} onClick={onRedo}>
            <Redo2 />
          </IconButton>
          <IconButton label="Clear drawing" disabled={!hasShapes} onClick={onClear}>
            <Trash2 />
          </IconButton>
          <Button size="sm" className="ml-0.5" title="Add the drawing for the agent" disabled={adding || !hasShapes} onClick={onAdd}>
            {adding ? <Loader2 className="size-3.5 animate-spin" /> : null}
            Add
          </Button>
        </>
      ) : null}

      <IconButton label="Close (Esc)" onClick={onRequestClose}>
        <X />
      </IconButton>
    </div>
  );
}
