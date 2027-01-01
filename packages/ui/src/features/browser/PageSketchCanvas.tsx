import type { PointerEvent, RefObject } from "react";
import { cn } from "@/lib/utils";
import {
  STEP_RADIUS,
  TEXT_SIZE,
  arrowHead,
  boxOf,
  type SketchPoint,
  type SketchShape,
  type SketchTextDraft,
  type SketchTool,
} from "./sketchGeometry";

function renderShapeSvg(shape: SketchShape) {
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
      return <polyline key={shape.id} {...common} points={shape.points.map((p) => `${p.x},${p.y}`).join(" ")} />;
    case "line":
      return <line key={shape.id} {...common} x1={shape.from.x} y1={shape.from.y} x2={shape.to.x} y2={shape.to.y} />;
    case "arrow": {
      const [a, b] = arrowHead(shape.from, shape.to, shape.width);
      return (
        <g key={shape.id} {...common}>
          <line x1={shape.from.x} y1={shape.from.y} x2={shape.to.x} y2={shape.to.y} />
          <polyline points={`${a.x},${a.y} ${shape.to.x},${shape.to.y} ${b.x},${b.y}`} />
        </g>
      );
    }
    case "rect": {
      const box = boxOf(shape.from, shape.to);
      return <rect key={shape.id} {...common} x={box.x} y={box.y} width={box.w} height={box.h} rx={3} />;
    }
    case "ellipse": {
      const box = boxOf(shape.from, shape.to);
      return (
        <ellipse
          key={shape.id}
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
        <g key={shape.id}>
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
          key={shape.id}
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

export type PageSketchCanvasProps = {
  tool: SketchTool;
  color: string;
  width: number;
  shapes: SketchShape[];
  drawing: SketchShape | null;
  textDraft: SketchTextDraft | null;
  svgRef: RefObject<SVGSVGElement | null>;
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
        {shapes.map(renderShapeSvg)}
        {drawing ? renderShapeSvg(drawing) : null}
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
          className="pointer-events-auto absolute rounded-md border border-primary/70 bg-background/85 px-1.5 py-0.5 font-semibold shadow-menu outline-none"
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
