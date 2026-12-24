import { useEffect, useState } from "react";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { notchApi } from "./notchApi";
import type { NotchSnapshot } from "./types";

/** What this display's notch should show. Go sends each change to this window alone. */
export function useNotchSnapshot(displayId: number): NotchSnapshot | null {
  const [snap, setSnap] = useState<NotchSnapshot | null>(null);
  useEffect(() => {
    let told = false;
    const off = EventsOn("notch:snapshot", (next: NotchSnapshot) => {
      told = true;
      setSnap(next);
    });
    // Whatever was sent before this page could listen. A change that arrived
    // since is newer.
    void notchApi
      .snapshot(displayId)
      .then((first) => {
        if (!told && first) setSnap(first);
      })
      .catch(() => undefined);
    return () => {
      told = true;
      off?.();
    };
  }, [displayId]);
  return snap;
}
