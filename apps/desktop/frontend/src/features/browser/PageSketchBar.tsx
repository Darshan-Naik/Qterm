import { useEffect, useRef, type ReactNode } from "react";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { WithTooltip } from "@/components/ui/tooltip";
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

const BAR_BUTTON =
  "flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground disabled:pointer-events-none disabled:opacity-40";

function renderBarButton(opts: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <WithTooltip label={opts.label}>
      <button
        type="button"
        aria-label={opts.label}
        aria-pressed={opts.active}
        disabled={opts.disabled}
        onClick={opts.onClick}
        className={cn(BAR_BUTTON, opts.active && "bg-accent text-foreground")}
      >
        {opts.children}
      </button>
    </WithTooltip>
  );
}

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
      <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-border/60 bg-sidebar/80 px-2.5 text-[11.5px]">
        <span className="truncate text-muted-foreground">Discard your unsaved markings?</span>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onCancelDiscard}
            className="h-6 rounded-md px-2 text-[11px] text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
          >
            Keep
          </button>
          <button
            type="button"
            onClick={onConfirmDiscard}
            className="h-6 rounded-md bg-destructive px-2 text-[11px] font-medium text-white transition-colors hover:bg-destructive/90"
          >
            Discard
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={barRef}
      className="flex min-h-9 shrink-0 flex-wrap items-center gap-0.5 border-b border-border/60 bg-sidebar/80 px-2 py-1"
    >
      {renderBarButton({
        label: "Select an element to comment on",
        active: tool === "pick",
        onClick: () => onSelectTool("pick"),
        children: <MousePointer2 className="size-3.5" />,
      })}
      {renderBarButton({
        label: "Pen",
        active: tool === "pen",
        onClick: () => onSelectTool("pen"),
        children: <Pencil className="size-3.5" />,
      })}
      <DropdownMenu>
        <WithTooltip label="Shapes">
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="Shapes"
              aria-pressed={isShapeTool}
              className={cn(BAR_BUTTON, isShapeTool && "bg-accent text-foreground")}
            >
              <ShapeIcon className="size-3.5" />
            </button>
          </DropdownMenuTrigger>
        </WithTooltip>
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
                <span className="flex size-3.5 items-center justify-center rounded-full border border-current text-[8px] font-bold">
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
      {renderBarButton({
        label: "Text",
        active: tool === "text",
        onClick: () => onSelectTool("text"),
        children: <Type className="size-3.5" />,
      })}

      {tool !== "pick" ? (
        <>
          <DropdownMenu>
            <WithTooltip label="Color">
              <DropdownMenuTrigger asChild>
                <button type="button" aria-label="Color" className={BAR_BUTTON}>
                  <span className="size-3.5 rounded-full" style={{ background: `var(${color})` }} />
                </button>
              </DropdownMenuTrigger>
            </WithTooltip>
            <DropdownMenuContent side="bottom" align="center" className="flex w-auto min-w-0 gap-0.5 p-1">
              {SKETCH_COLORS.map((name) => (
                <DropdownMenuItem
                  key={name}
                  aria-label="Color"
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
              <WithTooltip label="Stroke width">
                <DropdownMenuTrigger asChild>
                  <button type="button" aria-label="Stroke width" className={BAR_BUTTON}>
                    <span
                      className="w-3.5 rounded-full bg-foreground/80"
                      style={{ height: Math.max(1.5, width / 1.6) }}
                    />
                  </button>
                </DropdownMenuTrigger>
              </WithTooltip>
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
        <span className="ml-1 truncate text-[11px] text-muted-foreground">
          Click an element or pick a draw tool
        </span>
      )}

      <span className="flex-1" />

      {hasShapes || canUndo || canRedo ? (
        <>
          <span className="mx-0.5 h-4 w-px bg-border" />
          {renderBarButton({
            label: "Undo",
            disabled: !canUndo,
            onClick: onUndo,
            children: <Undo2 className="size-3.5" />,
          })}
          {renderBarButton({
            label: "Redo",
            disabled: !canRedo,
            onClick: onRedo,
            children: <Redo2 className="size-3.5" />,
          })}
          {renderBarButton({
            label: "Clear drawing",
            disabled: !hasShapes,
            onClick: onClear,
            children: <Trash2 className="size-3.5" />,
          })}
          <button
            type="button"
            onClick={onAdd}
            disabled={adding || !hasShapes}
            title="Add marked screenshot for the agent"
            className="ml-0.5 inline-flex h-6 items-center gap-1 rounded-md bg-primary px-2 text-[11px] font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
          >
            {adding ? <Loader2 className="size-3 animate-spin" /> : null}
            Add
          </button>
        </>
      ) : null}

      {renderBarButton({
        label: "Close (Esc)",
        onClick: onRequestClose,
        children: <X className="size-3.5" />,
      })}
    </div>
  );
}
