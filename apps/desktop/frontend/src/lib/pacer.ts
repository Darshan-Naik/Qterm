/** Runs `run` at once, then at most once per `gapMs`, never dropping the last ask. */
export function createPacer(run: () => void, gapMs: number) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let asked = false;
  const open = () => {
    timer = null;
    if (!asked) return;
    asked = false;
    fire();
  };
  const fire = () => {
    timer = setTimeout(open, gapMs);
    run();
  };
  return {
    ask() {
      if (timer) asked = true;
      else fire();
    },
    stop() {
      if (timer) clearTimeout(timer);
      timer = null;
      asked = false;
    },
  };
}
