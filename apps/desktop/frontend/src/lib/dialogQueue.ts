/**
 * Whose turn it is to be on screen. A question waits behind the one being
 * answered: a second dialog on top of the first, or one that throws the first
 * away, would answer for the user.
 */
export type DialogLine = {
  /** Runs `show` once nothing else is up. */
  take: (show: () => void) => void;
  done: () => void;
};

export function createDialogLine(): DialogLine {
  const waiting: (() => void)[] = [];
  let busy = false;
  const next = () => {
    const show = busy ? undefined : waiting.shift();
    if (!show) return;
    busy = true;
    show();
  };
  return {
    take: (show) => {
      waiting.push(show);
      next();
    },
    done: () => {
      busy = false;
      next();
    },
  };
}

export type PendingDialog<TOptions> = { id: number; options: TOptions };

/** Between code that asks the user something and the one dialog that shows it. */
export function createDialogQueue<TOptions, TValue>(line: DialogLine) {
  let current: (PendingDialog<TOptions> & { resolve: (value: TValue) => void }) | null = null;
  let nextId = 1;
  const listeners = new Set<() => void>();
  const show = (next: typeof current) => {
    current = next;
    for (const fn of listeners) fn();
  };
  return {
    ask: (options: TOptions): Promise<TValue> =>
      new Promise((resolve) => line.take(() => show({ id: nextId++, options, resolve }))),
    /** The user's answer to the question on screen. */
    settle: (value: TValue) => {
      if (!current) return;
      const { resolve } = current;
      show(null);
      resolve(value);
      line.done();
    },
    current: (): PendingDialog<TOptions> | null => current,
    subscribe: (fn: () => void) => {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
  };
}

/** One line for every kind of question the app asks. */
export const appDialogs = createDialogLine();
