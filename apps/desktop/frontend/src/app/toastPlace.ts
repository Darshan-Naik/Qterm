import { viewportRect } from "@/lib/viewportRect";

export const TOAST_EDGE = 16;
export const TOAST_WIDTH = 320;

/** How far up the corner a toast sits: over a prompt box that reaches there, so it never lies on Send. */
export function toastBottom(): number {
  const zoom = Number(document.documentElement.style.getPropertyValue("--ui-zoom")) || 1;
  const from = window.innerWidth - (TOAST_EDGE + TOAST_WIDTH) * zoom;
  let bottom = TOAST_EDGE;
  for (const el of document.querySelectorAll<HTMLElement>("[data-composer]")) {
    const box = viewportRect(el);
    // One low down that a toast in the corner would cover.
    if (box.height === 0 || box.right < from || box.bottom < window.innerHeight - 200 * zoom) continue;
    bottom = Math.max(bottom, (window.innerHeight - box.top) / zoom + 12);
  }
  return Math.round(bottom);
}
