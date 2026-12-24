import { NotchOrb } from "./NotchOrb";
import { NotchProject } from "./NotchProject";
import { notchApi } from "./notchApi";
import { TONE_COLOR, type NotchTone } from "./notchView";
import type { NotchRow } from "./types";

/** One agent in the open list. The project has its own colour, so the orb keeps the status one. */
export function NotchSessionRow({ row, tone }: { row: NotchRow; tone: NotchTone }) {
  return (
    <button
      type="button"
      onClick={() => notchApi.openSession(row.sessionId)}
      className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors data-[lit]:bg-white/10"
    >
      <NotchOrb tone={tone} color={TONE_COLOR[tone]} size={13} />
      <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-white/90">{row.name}</span>
      <NotchProject name={row.project} color={row.color} className="max-w-36 shrink-0 text-white/50" />
    </button>
  );
}
