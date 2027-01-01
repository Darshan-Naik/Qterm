import { useLayoutEffect, useState, type RefObject } from "react";

/** The height of what is in `ref`, known before it is first painted. */
export function useContentHeight(ref: RefObject<HTMLElement | null>): number {
  const [height, setHeight] = useState(0);
  const measure = () => {
    if (ref.current) setHeight(Math.ceil(ref.current.getBoundingClientRect().height));
  };
  // Every render may change the content, and there are few. The observer has
  // what grows without one, like a reply being typed.
  useLayoutEffect(measure);
  useLayoutEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(measure);
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [ref]);
  return height;
}
