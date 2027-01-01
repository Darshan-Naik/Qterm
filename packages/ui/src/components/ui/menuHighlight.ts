export type HighlightRect = {
  top: number;
  left: number;
  width: number;
  height: number;
  destructive: boolean;
};

export type RectLike = {
  top: number;
  left: number;
  width: number;
  height: number;
};

export type ContainerMetrics = {
  rect: RectLike;
  offsetWidth: number;
  offsetHeight: number;
  clientTop: number;
  clientLeft: number;
  scrollTop: number;
  scrollLeft: number;
};

/**
 * Turns a highlighted menu item's viewport rect into coordinates inside the
 * menu popup's own CSS layout space, cancelling both app zoom (`--ui-zoom`)
 * and any opening scale animation on the menu wrapper.
 */
export function computeHighlightRect(
  container: ContainerMetrics,
  item: RectLike,
  destructive: boolean,
): HighlightRect {
  const scaleX = container.offsetWidth > 0 ? container.rect.width / container.offsetWidth : 1;
  const scaleY = container.offsetHeight > 0 ? container.rect.height / container.offsetHeight : 1;
  const sx = scaleX > 0.01 ? scaleX : 1;
  const sy = scaleY > 0.01 ? scaleY : 1;
  return {
    top: (item.top - container.rect.top) / sy - container.clientTop + container.scrollTop,
    left: (item.left - container.rect.left) / sx - container.clientLeft + container.scrollLeft,
    width: item.width / sx,
    height: item.height / sy,
    destructive,
  };
}
