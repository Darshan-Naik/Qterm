import type { ReactNode } from "react";
import type { Housing } from "./types";

/** The island's top line: something either side, and nothing behind the camera. */
export function NotchStrip({ housing, left, right }: { housing: Housing; left: ReactNode; right: ReactNode }) {
  return (
    <div className="flex shrink-0 items-center px-3.5" style={{ height: housing.height }}>
      <div className="flex min-w-0 flex-1 items-center gap-1.5">{left}</div>
      <span className="shrink-0" style={{ width: housing.width }} aria-hidden />
      <div className="flex min-w-0 flex-1 items-center justify-end gap-1">{right}</div>
    </div>
  );
}
