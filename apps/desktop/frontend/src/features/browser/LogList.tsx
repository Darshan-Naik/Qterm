import { useEffect, useRef, type ReactNode } from "react";

/** A log that stays at its newest line as more come, until it is scrolled up. */
export function LogList({ count, children }: { count: number; children: ReactNode }) {
  const list = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);

  useEffect(() => {
    const el = list.current;
    if (el && pinned.current) el.scrollTop = el.scrollHeight;
  }, [count]);

  return (
    <div
      ref={list}
      className="min-h-0 flex-1 overflow-auto"
      onScroll={({ currentTarget: el }) => {
        pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
      }}
    >
      {children}
    </div>
  );
}
