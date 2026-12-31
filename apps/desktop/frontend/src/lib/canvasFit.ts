// Gives a small, moving canvas one pixel of its own for every pixel of the
// screen it covers, so it stays as sharp as a vector: at any display, at any
// zoom of the window, and inside a view that is itself scaled (the team graph).
// Nothing tells a page when the last of those changes, so what draws every
// frame asks now and then.
const CHECK_EVERY = 8;

/** Sizes `canvas` for `cssPx` on the screen. True when that cleared it. */
export function fitCanvas(canvas: HTMLCanvasElement, cssPx: number): boolean {
  const px = Math.max(1, Math.round(cssPx * (window.devicePixelRatio || 1)));
  if (canvas.width === px && canvas.height === px) return false;
  canvas.width = px;
  canvas.height = px;
  return true;
}

/** A check to call on every frame: looks at the canvas on some of them, and fits it. */
export function createCanvasFitter(canvas: HTMLCanvasElement): () => void {
  let frames = 0;
  return () => {
    if (frames++ % CHECK_EVERY) return;
    const { width } = canvas.getBoundingClientRect();
    if (width > 0) fitCanvas(canvas, width);
  };
}
