/**
 * The thought-orbs only take a hex / rgb() tint, and the theme tokens are
 * oklch. Paint the colour into a 1x1 canvas and read the pixel back: the
 * browser does the colour-space conversion. Cached, as there are few tokens.
 */
const cache = new Map<string, string>();
let probe: CanvasRenderingContext2D | null = null;

export function cssColorToRgb(color: string): string | undefined {
  if (!color) return undefined;
  const hit = cache.get(color);
  if (hit) return hit;
  probe ??= document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!probe) return undefined;
  probe.clearRect(0, 0, 1, 1);
  probe.fillStyle = color;
  probe.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = probe.getImageData(0, 0, 1, 1).data;
  if (a === 0) return undefined;
  const rgb = `rgb(${r}, ${g}, ${b})`;
  cache.set(color, rgb);
  return rgb;
}
