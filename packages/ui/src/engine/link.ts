/**
 * How the page reaches the engine: the Go program that runs the sessions. The
 * page is the same wherever it is shown, and only this differs. In the app's
 * window the calls go through Wails (apps/desktop/frontend/src/wailsLink.ts), in
 * a browser over a socket (socketLink.ts). Each app's entry picks one before
 * anything else runs, and the rest of the page never finds out which.
 */
export type EngineEvent = { name: string; data: unknown };

export type Link = {
  /** Calls a method by its full name or its number in the bindings. */
  call(method: string | number, args: unknown[]): Promise<unknown>;
  /** Hears an event until told to stop. */
  on(name: string, hear: (event: EngineEvent) => void): () => void;
  /** Raises an event for the other windows. */
  emit(name: string, data?: unknown): void;
  /** Opens a link outside the page. */
  openURL(url: string): Promise<void>;
  /**
   * The app's own window, on a Mac. What only that can show hangs on it: the
   * built-in browser, windows of their own, the system's pickers.
   */
  window: NativeWindow | null;
};

export type NativeWindow = {
  name(): Promise<string>;
  isFullscreen(): Promise<boolean>;
  toggleMaximise(): Promise<void>;
  reload(): void;
};

let current: Link | null = null;

export function setLink(link: Link): void {
  current = link;
}

export function link(): Link {
  if (!current) throw new Error("the page started before its link to the engine");
  return current;
}

/** Whether the page is in the Mac app's own window, and not in a browser. */
export const inMacApp = (): boolean => link().window !== null;
