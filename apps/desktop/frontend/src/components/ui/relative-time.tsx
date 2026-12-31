import { useSyncExternalStore } from "react";
import { formatDateTime, formatTime } from "@/lib/formatTime";

// One clock for every time on screen, running while there is one.
let now = Date.now();
let timer = 0;
const listeners = new Set<() => void>();

function subscribe(onTick: () => void) {
  listeners.add(onTick);
  if (listeners.size === 1) {
    now = Date.now();
    timer = window.setInterval(() => {
      now = Date.now();
      for (const fn of listeners) fn();
    }, 60_000);
  }
  return () => {
    listeners.delete(onTick);
    if (listeners.size === 0) window.clearInterval(timer);
  };
}
const read = () => now;

/** How long ago something was, kept right while it is on screen, with when exactly as its tooltip. */
export function RelativeTime({
  at,
  format = formatTime,
  title,
  className,
}: {
  at: number;
  format?: (at: number, now: number) => string;
  title?: string;
  className?: string;
}) {
  // The clock may be up to a minute behind something that just happened.
  const tick = useSyncExternalStore(subscribe, read, read);
  return (
    <time className={className} title={title ?? formatDateTime(at)}>
      {format(at, Math.max(tick, at))}
    </time>
  );
}
