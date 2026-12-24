import { Hand } from "lucide-react";
import { NotchOrb } from "./NotchOrb";
import { notchApi } from "./notchApi";
import { headline, topSession, TONE_COLOR } from "./notchView";
import type { NotchSnapshot } from "./types";

/** The status either side of the camera: an orb, and how many it speaks for. */
export function NotchCompact({ snap }: { snap: NotchSnapshot }) {
  const head = headline(snap);
  if (!head) return null;
  return (
    <button
      type="button"
      aria-label="Open Qterm"
      onClick={() => notchApi.openSession(topSession(snap))}
      className="flex w-full items-center text-white"
      style={{ height: snap.housing.height }}
    >
      <span className="flex flex-1 justify-end pr-2.5">
        <NotchOrb tone={head.tone} color={head.color} size={16} />
      </span>
      <span className="shrink-0" style={{ width: snap.housing.width }} aria-hidden />
      <span className="flex flex-1 justify-start pl-2.5">
        <span
          className="flex items-center gap-1 text-[11px] font-medium leading-none tabular-nums"
          style={{ color: TONE_COLOR[head.tone] }}
        >
          {head.tone === "waiting" ? <Hand className="size-2.5" /> : null}
          {head.count}
        </span>
      </span>
    </button>
  );
}
