// A panel sliding open or shut resizes the workspace on every frame. What does
// real work per size, like a terminal reflowing its whole buffer, waits for the
// end and does it once.

/** For an animation whose end is never told: interrupted, or its panel gone. */
const MAX_SLIDE_MS = 800;

const listeners = new Set<() => void>();
let sliding = 0;

export function isLayoutSliding(): boolean {
  return sliding > 0;
}

/** Call when a slide starts, and what it returns when it ends. */
export function beginLayoutSlide(maxMs = MAX_SLIDE_MS): () => void {
  sliding++;
  let done = false;
  const end = () => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    sliding--;
    if (sliding === 0) for (const listener of [...listeners]) listener();
  };
  const timer = setTimeout(end, maxMs);
  return end;
}

/** Hears when the last slide running ends. */
export function onLayoutSlideEnd(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
