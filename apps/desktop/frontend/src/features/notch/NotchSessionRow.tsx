import { Check, Loader2 } from "lucide-react";
import { NotchProjectTag } from "./NotchProjectTag";
import { NOTCH_COLORS } from "./notchTokens";
import type { NotchActivityRow } from "./types";

export type NotchRowTone = "input" | "running" | "done";

type NotchSessionRowProps = {
  row: NotchActivityRow;
  tone: NotchRowTone;
  onOpen: (sessionId: string) => void;
};

/** One session in the hub; clicking opens it. */
export function NotchSessionRow({ row, tone, onOpen }: NotchSessionRowProps) {
  return (
    <button
      type="button"
      onClick={() => onOpen(row.sessionId)}
      className="group flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-white/[0.09]"
    >
      <span className="flex size-4 shrink-0 items-center justify-center">
        {tone === "input" ? (
          <span
            className="size-2 rounded-full"
            style={{ backgroundColor: NOTCH_COLORS.waiting, boxShadow: "0 0 7px rgba(245, 158, 11, 0.7)" }}
          />
        ) : tone === "running" ? (
          <Loader2 className="size-3 animate-spin" style={{ color: NOTCH_COLORS.running }} />
        ) : (
          <Check className="size-3" style={{ color: NOTCH_COLORS.done }} />
        )}
      </span>
      <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-white/92 group-hover:text-white">
        {row.name}
      </span>
      <NotchProjectTag
        project={row.project}
        color={row.color}
        className="max-w-[140px] shrink-0 text-[10.5px] text-white/48"
      />
    </button>
  );
}
