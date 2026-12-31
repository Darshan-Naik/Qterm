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
export const STEP_RADIUS = 11;
export const TEXT_SIZE = 15;

export function arrowHead(from: SketchPoint, to: SketchPoint, width: number): [SketchPoint, SketchPoint] {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const length = 8 + width * 3;
  const spread = Math.PI / 7;
  return [
    { x: to.x - length * Math.cos(angle - spread), y: to.y - length * Math.sin(angle - spread) },
    { x: to.x - length * Math.cos(angle + spread), y: to.y - length * Math.sin(angle + spread) },
  ];
}

export function boxOf(from: SketchPoint, to: SketchPoint) {
  return {
    x: Math.min(from.x, to.x),
    y: Math.min(from.y, to.y),
    w: Math.abs(to.x - from.x),
    h: Math.abs(to.y - from.y),
  };
}

/** Paint vector sketch shapes onto a canvas over a captured screenshot. */
export function drawSketchShapes(ctx: CanvasRenderingContext2D, shapes: SketchShape[]) {
  const css = getComputedStyle(document.documentElement);
  const resolve = (name: string) => css.getPropertyValue(name).trim() || css.getPropertyValue("--destructive").trim();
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
