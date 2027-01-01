// The arithmetic behind the image viewer: pure, so it can be tested.

export type Size = { w: number; h: number };
export type Point = { x: number; y: number };

export const MIN_SCALE = 0.02;
export const MAX_SCALE = 32;
/** Room left around a picture fitted to the pane. */
export const PADDING = 16;

export const clampScale = (scale: number): number => Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));

/** The scale at which the whole picture shows, never above its real size: a small icon stays sharp. */
export function fitScale(image: Size, pane: Size): number {
  if (image.w <= 0 || image.h <= 0) return 1;
  return clampScale(Math.min(1, (pane.w - 2 * PADDING) / image.w, (pane.h - 2 * PADDING) / image.h));
}

/** How far one axis is scrolled to keep the point under the pointer still while the scale changes. */
export function scrollFor(axis: {
  /** The picture's length at scale 1, and the pane's. */
  image: number;
  pane: number;
  scroll: number;
  /** The pointer, from the pane's edge. */
  at: number;
  from: number;
  to: number;
}): number {
  // A picture smaller than the pane is centred in it, so it has an offset
  // that scrolling doesn't account for.
  const offset = (scale: number) => Math.max(PADDING, (axis.pane - axis.image * scale) / 2);
  const onImage = (axis.scroll + axis.at - offset(axis.from)) / axis.from;
  return Math.max(0, onImage * axis.to + offset(axis.to) - axis.at);
}

/** The scale a double click goes to: fitted, or from there to real size (double, when that is the fit). */
export function toggledScale(scale: number, fit: number): number {
  if (Math.abs(scale - fit) > fit * 0.01) return fit;
  return fit < 1 ? 1 : 2;
}
