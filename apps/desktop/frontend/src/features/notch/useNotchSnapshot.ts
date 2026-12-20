import { useEffect, useState } from "react";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { getNotchSnapshot, notchSnapshotEvent } from "./notchApi";
import type { NotchSnapshot } from "./types";

/** The latest snapshot Go pushed for this display's notch window. */
export function useNotchSnapshot(displayId: number): NotchSnapshot | null {
  const [snapshot, setSnapshot] = useState<NotchSnapshot | null>(null);
  useEffect(() => {
    let alive = true;
    const off = EventsOn(notchSnapshotEvent(displayId), (next: NotchSnapshot) => {
      if (alive) setSnapshot(next);
    });
    void getNotchSnapshot(displayId)
      .then((initial) => {
        if (alive && initial) setSnapshot((cur) => cur ?? initial);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
      off?.();
    };
  }, [displayId]);
  return snapshot;
}
