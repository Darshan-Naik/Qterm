// Runs warm-up pieces one at a time in idle gaps, only while the user leaves
// the window alone. No DOM here, so its timing can be tested.

export const WARM_UP_QUIET_MS = 1_200;

export type WarmUpGuard = { readonly interrupted: boolean };

/**
 * Returning `false` says it gave way because `guard.interrupted` turned true
 * while it was loading, and is to run again after the next quiet gap.
 */
export type WarmUpPiece = (guard: WarmUpGuard) => unknown;

export type WarmUpRuntime = {
  now: () => number;
  setTimer: (fn: () => void, ms: number) => number;
  clearTimer: (id: number) => void;
  /** Calls back when the page has nothing to do; returns what calls it off. */
  whenIdle: (fn: () => void) => () => void;
  onDone?: () => void;
};

export type WarmUpHandle = {
  /** The user did something: wait for them to be quiet again. */
  activity: () => void;
  cancel: () => void;
};

export function scheduleWarmUp(
  pieces: readonly WarmUpPiece[],
  runtime: WarmUpRuntime,
  quietMs = WARM_UP_QUIET_MS,
): WarmUpHandle {
  let index = 0;
  let stopped = false;
  let quietUntil = 0;
  let running: { interrupted: boolean } | null = null;
  let callOff = () => {};

  const finish = () => {
    if (stopped) return;
    stopped = true;
    if (running) running.interrupted = true;
    callOff();
    runtime.onDone?.();
  };

  const wait = () => {
    callOff();
    const timer = runtime.setTimer(() => {
      if (runtime.now() < quietUntil) wait();
      else callOff = runtime.whenIdle(onIdle);
    }, Math.max(0, quietUntil - runtime.now()));
    callOff = () => runtime.clearTimer(timer);
  };

  const onIdle = () => {
    if (runtime.now() < quietUntil) return wait();
    void run();
  };

  const run = async () => {
    const guard = (running = { interrupted: false });
    let again = false;
    try {
      again = (await pieces[index](guard)) === false;
    } catch {
      // Warming up only: the first real use says what is wrong.
    }
    running = null;
    if (!again) index++;
    if (stopped) return;
    if (index >= pieces.length) finish();
    else wait();
  };

  const activity = () => {
    if (stopped) return;
    quietUntil = runtime.now() + quietMs;
    if (running) running.interrupted = true;
    else wait();
  };

  if (pieces.length === 0) finish();
  else activity();
  return { activity, cancel: finish };
}
