import {
  useEffect,
  useRef,
  type PointerEvent,
  type ReactNode,
} from "react";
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

export type SketchPoint = { x: number; y: number };
export type SketchShapeKind = "line" | "arrow" | "rect" | "ellipse" | "step";
export type SketchTool = "pick" | "pen" | "text" | SketchShapeKind;

export type SketchShape = { id: string; color: string; width: number } & (
  | { kind: "pen"; points: SketchPoint[] }
  | { kind: "line" | "arrow" | "rect" | "ellipse"; from: SketchPoint; to: SketchPoint }
  | { kind: "step"; at: SketchPoint; n: number }
  | { kind: "text"; at: SketchPoint; text: string }
);

export type SketchTextDraft = { at: SketchPoint; value: string };

/** Theme status tokens so annotations remain legible in light and dark themes. */
export const SKETCH_COLORS = [
  "--status-error",
  "--status-waiting",
  "--status-success",
  "--primary",
  "--foreground",
] as const;

export const SKETCH_WIDTHS = [2, 4, 7] as const;
const STEP_RADIUS = 11;
const TEXT_SIZE = 15;

const SHAPE_TOOLS: { kind: SketchShapeKind; label: string; icon: typeof Square }[] = [
  { kind: "line", label: "Line", icon: Slash },
  { kind: "arrow", label: "Arrow", icon: ArrowUpRight },
  { kind: "rect", label: "Rectangle", icon: Square },
  { kind: "ellipse", label: "Ellipse", icon: Circle },
  { kind: "step", label: "Step", icon: Circle },
];

function arrowHead(from: SketchPoint, to: SketchPoint, width: number): [SketchPoint, SketchPoint] {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const length = 8 + width * 3;
  const spread = Math.PI / 7;
  return [
    { x: to.x - length * Math.cos(angle - spread), y: to.y - length * Math.sin(angle - spread) },
    { x: to.x - length * Math.cos(angle + spread), y: to.y - length * Math.sin(angle + spread) },
  ];
}

function boxOf(from: SketchPoint, to: SketchPoint) {
  return {
    x: Math.min(from.x, to.x),
    y: Math.min(from.y, to.y),
    w: Math.abs(to.x - from.x),
    h: Math.abs(to.y - from.y),
  };
}

function ShapeSvg({ shape }: { shape: SketchShape }) {
  const stroke = `var(${shape.color})`;
  const common = {
    stroke,
    strokeWidth: shape.width,
    fill: "none",
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };

  switch (shape.kind) {
    case "pen":
      return <polyline {...common} points={shape.points.map((p) => `${p.x},${p.y}`).join(" ")} />;
    case "line":
      return <line {...common} x1={shape.from.x} y1={shape.from.y} x2={shape.to.x} y2={shape.to.y} />;
    case "arrow": {
      const [a, b] = arrowHead(shape.from, shape.to, shape.width);
      return (
        <g {...common}>
          <line x1={shape.from.x} y1={shape.from.y} x2={shape.to.x} y2={shape.to.y} />
          <polyline points={`${a.x},${a.y} ${shape.to.x},${shape.to.y} ${b.x},${b.y}`} />
        </g>
      );
    }
    case "rect": {
      const box = boxOf(shape.from, shape.to);
      return <rect {...common} x={box.x} y={box.y} width={box.w} height={box.h} rx={3} />;
    }
    case "ellipse": {
      const box = boxOf(shape.from, shape.to);
      return (
        <ellipse
          {...common}
          cx={box.x + box.w / 2}
          cy={box.y + box.h / 2}
          rx={box.w / 2}
          ry={box.h / 2}
        />
      );
    }
    case "step":
      return (
        <g>
          <circle cx={shape.at.x} cy={shape.at.y} r={STEP_RADIUS} fill={stroke} />
          <text
            x={shape.at.x}
            y={shape.at.y}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize={12}
            fontWeight={700}
            fill="white"
          >
            {shape.n}
          </text>
        </g>
      );
    case "text":
      return (
        <text
          x={shape.at.x}
          y={shape.at.y}
          fontSize={TEXT_SIZE}
          fontWeight={600}
          fill={stroke}
          style={{ whiteSpace: "pre" }}
        >
          {shape.text}
        </text>
      );
  }
}

/** Paint vector sketch shapes onto a canvas over a captured screenshot. */
export function drawSketchShapes(ctx: CanvasRenderingContext2D, shapes: SketchShape[]) {
  const css = getComputedStyle(document.documentElement);
  const resolve = (name: string) => css.getPropertyValue(name).trim() || "#dc2626";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const shape of shapes) {
    const color = resolve(shape.color);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = shape.width;
    ctx.beginPath();
    switch (shape.kind) {
      case "pen":
        shape.points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.stroke();
        break;
      case "line":
        ctx.moveTo(shape.from.x, shape.from.y);
        ctx.lineTo(shape.to.x, shape.to.y);
        ctx.stroke();
        break;
      case "arrow": {
        const [a, b] = arrowHead(shape.from, shape.to, shape.width);
        ctx.moveTo(shape.from.x, shape.from.y);
        ctx.lineTo(shape.to.x, shape.to.y);
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(shape.to.x, shape.to.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        break;
      }
      case "rect": {
        const box = boxOf(shape.from, shape.to);
        ctx.roundRect(box.x, box.y, box.w, box.h, 3);
        ctx.stroke();
        break;
      }
      case "ellipse": {
        const box = boxOf(shape.from, shape.to);
        ctx.ellipse(box.x + box.w / 2, box.y + box.h / 2, box.w / 2, box.h / 2, 0, 0, Math.PI * 2);
        ctx.stroke();
        break;
      }
      case "step":
        ctx.arc(shape.at.x, shape.at.y, STEP_RADIUS, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "white";
        ctx.font = "700 12px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(String(shape.n), shape.at.x, shape.at.y);
        break;
      case "text":
        ctx.font = `600 ${TEXT_SIZE}px system-ui, sans-serif`;
        ctx.textAlign = "left";
        ctx.textBaseline = "alphabetic";
        ctx.fillText(shape.text, shape.at.x, shape.at.y);
        break;
    }
  }
}

/** Flatten vector marks onto a page snapshot PNG at the snapshot's native resolution. */
export async function compositeSketchToDataURL(
  snapshotDataUrl: string,
  canvasCssWidth: number,
  canvasCssHeight: number,
  shapes: SketchShape[]
): Promise<string> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("Couldn't read the page snapshot."));
    el.src = snapshotDataUrl;
  });

  const width = Math.max(1, img.naturalWidth || Math.round(canvasCssWidth));
  const height = Math.max(1, img.naturalHeight || Math.round(canvasCssHeight));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context unavailable.");

  ctx.drawImage(img, 0, 0, width, height);
  const sx = canvasCssWidth > 0 ? width / canvasCssWidth : 1;
  const sy = canvasCssHeight > 0 ? height / canvasCssHeight : 1;
  ctx.save();
  ctx.scale(sx, sy);
  drawSketchShapes(ctx, shapes);
  ctx.restore();
  return canvas.toDataURL("image/png");
}

const BAR_BUTTON =
  "flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground disabled:pointer-events-none disabled:opacity-40";

function BarButton({
  label,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <WithTooltip label={label}>
      <button
        type="button"
        aria-label={label}
        aria-pressed={active}
        disabled={disabled}
        onClick={onClick}
        className={cn(BAR_BUTTON, active && "bg-accent text-foreground")}
      >
        {children}
      </button>
    </WithTooltip>
  );
}

type PageSketchCanvasProps = {
  tool: SketchTool;
  color: string;
  width: number;
  shapes: SketchShape[];
  drawing: SketchShape | null;
  textDraft: SketchTextDraft | null;
  svgRef: React.RefObject<SVGSVGElement | null>;
  onCommit: (next: SketchShape[], before: SketchShape[]) => void;
  onDrawingChange: (next: SketchShape | null) => void;
  onTextDraftChange: (next: SketchTextDraft | null) => void;
  onCommitText: () => void;
};

/** Interactive SVG drawing surface laid over the frozen page snapshot. */
export function PageSketchCanvas({
  tool,
  color,
  width,
  shapes,
  drawing,
  textDraft,
  svgRef,
  onCommit,
  onDrawingChange,
  onTextDraftChange,
  onCommitText,
}: PageSketchCanvasProps) {
  const pointOf = (event: PointerEvent<SVGSVGElement>): SketchPoint => {
    const rect = svgRef.current!.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const onPointerDown = (event: PointerEvent<SVGSVGElement>) => {
    if (event.button !== 0 || tool === "pick") return;
    const at = pointOf(event);
    if (textDraft) {
      onCommitText();
      return;
    }
    if (tool === "text") {
      onTextDraftChange({ at, value: "" });
      return;
    }
    const id = crypto.randomUUID();
    if (tool === "step") {
      const n = shapes.filter((s) => s.kind === "step").length + 1;
      onCommit([...shapes, { id, kind: "step", color, width, at, n }], shapes);
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    onDrawingChange(
      tool === "pen"
        ? { id, kind: "pen", color, width, points: [at] }
        : { id, kind: tool, color, width, from: at, to: at }
    );
  };

  const onPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    if (!drawing) return;
    const at = pointOf(event);
    onDrawingChange(
      drawing.kind === "pen"
        ? { ...drawing, points: [...drawing.points, at] }
        : "to" in drawing
          ? { ...drawing, to: at }
          : drawing
    );
  };

  const onPointerUp = () => {
    if (!drawing) return;
    const tiny =
      drawing.kind === "pen"
        ? drawing.points.length < 2
        : "to" in drawing && Math.hypot(drawing.to.x - drawing.from.x, drawing.to.y - drawing.from.y) < 4;
    if (!tiny) onCommit([...shapes, drawing], shapes);
    onDrawingChange(null);
  };

  return (
    <div className="pointer-events-none absolute inset-0 z-20">
      <svg
        ref={svgRef}
        className={cn(
          "h-full w-full cursor-crosshair",
          tool === "pick" ? "pointer-events-none" : "pointer-events-auto"
        )}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        {shapes.map((shape) => (
          <ShapeSvg key={shape.id} shape={shape} />
        ))}
        {drawing ? <ShapeSvg shape={drawing} /> : null}
      </svg>

      {textDraft ? (
        <input
          autoFocus
          value={textDraft.value}
          onChange={(event) => onTextDraftChange({ ...textDraft, value: event.target.value })}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              onCommitText();
            } else if (event.key === "Escape") {
              event.preventDefault();
              onTextDraftChange(null);
            }
          }}
          onBlur={onCommitText}
          placeholder="Type, then Enter"
          className="pointer-events-auto absolute rounded border border-primary/70 bg-background/85 px-1.5 py-0.5 font-semibold shadow-sm outline-none"
          style={{
            left: textDraft.at.x,
            top: Math.max(4, textDraft.at.y - TEXT_SIZE - 4),
            fontSize: TEXT_SIZE,
            color: `var(${color})`,
          }}
        />
      ) : null}
    </div>
  );
}

type PageSketchBarProps = {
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
      <BarButton
        label="Select an element to comment on"
        active={tool === "pick"}
        onClick={() => onSelectTool("pick")}
      >
        <MousePointer2 className="size-3.5" />
      </BarButton>
      <BarButton label="Pen" active={tool === "pen"} onClick={() => onSelectTool("pen")}>
        <Pencil className="size-3.5" />
      </BarButton>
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
      <BarButton label="Text" active={tool === "text"} onClick={() => onSelectTool("text")}>
        <Type className="size-3.5" />
      </BarButton>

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
          <BarButton label="Undo" disabled={!canUndo} onClick={onUndo}>
            <Undo2 className="size-3.5" />
          </BarButton>
          <BarButton label="Redo" disabled={!canRedo} onClick={onRedo}>
            <Redo2 className="size-3.5" />
          </BarButton>
          <BarButton label="Clear drawing" disabled={!hasShapes} onClick={onClear}>
            <Trash2 className="size-3.5" />
          </BarButton>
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

      <BarButton label="Close (Esc)" onClick={onRequestClose}>
        <X className="size-3.5" />
      </BarButton>
    </div>
  );
}
