import { useEffect, useState, type RefObject } from "react";

/** Whether an element is at least `width` px wide. Renders again only when that changes. */
export function useRoomFor(ref: RefObject<HTMLElement | null>, width: number): boolean {
  const [room, setRoom] = useState(true);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    // Nothing is laid out behind another tab: what fit still does.
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 0) setRoom(entry.contentRect.width >= width);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, width]);
  return room;
}
