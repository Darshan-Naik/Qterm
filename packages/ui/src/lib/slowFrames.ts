/**
 * requestAnimationFrame for small moving things, about 30 times a second. At
 * the display's own rate (120 on a ProMotion screen) every status orb costs a
 * style and paint pass per frame, enough for macOS to flag the app for energy.
 * Everything asking within a step is drawn in the same frame, a hidden window
 * gets none, and with nothing moving nothing is scheduled.
 */
const FULL_FPS = 30;
let stepMs = 1000 / FULL_FPS;

type Draw = (now: number) => void;
type Clock = {
  later: (run: () => void, ms: number) => unknown;
  frame: (run: Draw) => unknown;
};

export function createSlowFrames({ later, frame }: Clock) {
  let waiting = new Set<Draw>();
  let pending = false;
  const step = (now: number) => {
    pending = false;
    const due = waiting;
    waiting = new Set();
    for (const draw of due) draw(now);
  };
  return {
    /** Calls `draw` once, on the next step. */
    request(draw: Draw) {
      waiting.add(draw);
      if (pending) return;
      pending = true;
      later(() => frame(step), stepMs);
    },
    /** Takes `draw` back. Fine for one that isn't waiting. */
    cancel(draw: Draw) {
      waiting.delete(draw);
    },
  };
}

const shared = createSlowFrames({
  later: (run, ms) => window.setTimeout(run, ms),
  frame: (run) => requestAnimationFrame(run),
});

export const requestSlowFrame = shared.request;
export const cancelSlowFrame = shared.cancel;

/** Slows everything here in this window until the returned call: for an orb shown small, all day. */
export function slowDown(fps: number): () => void {
  stepMs = 1000 / fps;
  return () => {
    stepMs = 1000 / FULL_FPS;
  };
}
