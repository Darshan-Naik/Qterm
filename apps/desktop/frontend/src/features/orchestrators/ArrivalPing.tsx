import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";
import { messageKindColor, messageKindLabel, type OrchestratorMessageKind } from "./graphGeometry";

export type NodePing = {
  key: string;
  kind: OrchestratorMessageKind;
  fromLabel: string;
  preview: string;
};

/** A message landing on a node: a ripple in its colour, and what it says in a bubble beside it. */
export function ArrivalPing({ ping, below }: { ping: NodePing | undefined; below?: boolean }) {
  if (!ping) return null;
  const color = messageKindColor(ping.kind);
  return (
    <>
      <span
        key={`ripple-${ping.key}`}
        className="orchestrator-node-ping pointer-events-none absolute inset-0 rounded-lg"
        style={{ "--ping": color } as CSSProperties}
      />
      <span
        key={`bubble-${ping.key}`}
        className={cn(
          "orchestrator-node-bubble pointer-events-none absolute left-1/2 z-30 flex max-w-[260px] items-center gap-1.5 whitespace-nowrap rounded-full border bg-popover px-2.5 py-[3px] shadow-md",
          below ? "top-[calc(100%+8px)]" : "bottom-[calc(100%+8px)]"
        )}
        style={{ borderColor: `color-mix(in oklab, ${color} 55%, transparent)` }}
      >
        <span className="size-1.5 shrink-0 rounded-full" style={{ background: color }} />
        <span
          className="shrink-0 font-mono text-micro uppercase tracking-[0.08em]"
          style={{ color }}
        >
          {messageKindLabel(ping.kind)}
        </span>
        <span className="max-w-[10rem] shrink-0 truncate text-micro font-semibold text-foreground">
          {ping.fromLabel}
        </span>
        {ping.preview ? (
          <span className="min-w-0 truncate text-micro text-muted-foreground">
            {ping.preview}
          </span>
        ) : null}
      </span>
    </>
  );
}
