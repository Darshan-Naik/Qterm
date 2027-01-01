/**
 * An element's rect in viewport px, the space pointer events are in. Under the
 * app's zoom some WebKit builds report rects in the zoomed element's own px;
 * those are scaled back.
 */
export function viewportRect(el: HTMLElement): DOMRect {
  const rect = el.getBoundingClientRect();
  const zoom = Number(document.documentElement.style.getPropertyValue("--ui-zoom")) || 1;
  if (zoom === 1 || el.offsetWidth === 0 || Math.abs(rect.width / el.offsetWidth - 1) >= 0.01) return rect;
  return new DOMRect(rect.left * zoom, rect.top * zoom, rect.width * zoom, rect.height * zoom);
}
