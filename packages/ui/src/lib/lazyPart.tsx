import { useEffect, useState, type ComponentType } from "react";

export type LazyPart<P extends object> = ComponentType<P> & {
  /** Loads its code ahead of the first use. */
  warm: () => Promise<unknown>;
};

/**
 * A part of the app whose code comes when it is first shown. Unlike React's own
 * `lazy` it doesn't suspend: that holds a part back 300ms once its place has been
 * empty for a frame, however soon the code is there. Warmed, it draws at once.
 */
export function lazyPart<P extends object>(load: () => Promise<ComponentType<P>>): LazyPart<P> {
  let ready: ComponentType<P> | null = null;
  let loading: Promise<ComponentType<P>> | null = null;
  const warm = () => {
    loading ??= load().then(
      (part) => (ready = part),
      (error: unknown) => {
        loading = null;
        throw error;
      },
    );
    return loading;
  };

  function Part(props: P) {
    // Settled as it mounts, so code that arrives later never swaps it for another.
    const [part, setPart] = useState(() => ({ Shown: ready, error: null as unknown }));
    useEffect(() => {
      if (part.Shown || part.error) return;
      let alive = true;
      warm().then(
        (Shown) => alive && setPart({ Shown, error: null }),
        (error: unknown) => alive && setPart({ Shown: null, error }),
      );
      return () => {
        alive = false;
      };
    }, [part]);
    if (part.error) throw part.error;
    return part.Shown ? <part.Shown {...props} /> : null;
  }
  Part.warm = warm;
  return Part;
}
