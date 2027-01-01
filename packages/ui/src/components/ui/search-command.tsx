import { useEffect, useRef, useState, type ComponentProps } from "react";
import { Command } from "cmdk";

const SELECTED = '[cmdk-item][aria-selected="true"]';
const FIRST = '[cmdk-item]:not([aria-disabled="true"])';

/**
 * A command list whose results come from us rather than its own filter. It
 * always has something selected while there are results: the list picks its
 * first item as the query changes, but results that arrive after that can
 * replace the picked one, and Enter then did nothing.
 */
export function SearchCommand(props: Omit<ComponentProps<typeof Command>, "value" | "onValueChange" | "shouldFilter">) {
  const ref = useRef<HTMLDivElement>(null);
  const [value, setValue] = useState("");

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    let frame = 0;
    const settle = () => {
      frame = 0;
      if (root.querySelector(SELECTED)) return;
      const first = root.querySelector(FIRST);
      if (first) setValue(first.getAttribute("data-value") ?? "");
    };
    // After the list's own pass over the new items.
    const soon = () => {
      frame ||= requestAnimationFrame(settle);
    };
    soon();
    const observer = new MutationObserver(soon);
    observer.observe(root, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);

  return <Command ref={ref} value={value} onValueChange={setValue} shouldFilter={false} {...props} />;
}
