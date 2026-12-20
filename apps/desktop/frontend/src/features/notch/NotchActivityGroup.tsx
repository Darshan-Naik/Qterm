import type { ReactNode } from "react";
import { NotchSessionRow, type NotchRowTone } from "./NotchSessionRow";
import type { NotchActivityRow } from "./types";

const MAX_ROWS = 5;

type NotchActivityGroupProps = {
  label: ReactNode;
  labelClassName: string;
  rows: NotchActivityRow[];
  tone: NotchRowTone;
  onOpen: (sessionId: string) => void;
};

/** A labelled group of sessions in the hub: needs you, running or done. */
export function NotchActivityGroup({ label, labelClassName, rows, tone, onOpen }: NotchActivityGroupProps) {
  if (rows.length === 0) return null;
  return (
    <div className="flex flex-col gap-0.5">
      <div
        className={`flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider ${labelClassName}`}
      >
        {label}
      </div>
      {rows.slice(0, MAX_ROWS).map((row) => (
        <NotchSessionRow key={row.sessionId} row={row} tone={tone} onOpen={onOpen} />
      ))}
    </div>
  );
}
