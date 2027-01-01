import { link } from "./link";

/**
 * What the generated bindings import as "@wailsio/runtime" (see the alias in
 * vite.config.ts): the same names, over whichever link the page has.
 */
export type CancellablePromise<T> = Promise<T>;
export const CancellablePromise = Promise;

export const Call = {
  // The bindings say what each one answers with.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ByID: (id: number, ...args: unknown[]) => link().call(id, args) as Promise<any>,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ByName: (name: string, ...args: unknown[]) => link().call(name, args) as Promise<any>,
};

/** The generated event types ask for this, and make none. */
export const Create = { Events: {} as Record<string, unknown> };
