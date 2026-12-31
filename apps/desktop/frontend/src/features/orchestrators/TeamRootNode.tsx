import type { PointerEvent as ReactPointerEvent } from "react";
import { cn } from "@/lib/utils";
import { ArrivalPing, type NodePing } from "./ArrivalPing";
import { NODE_H, NODE_W } from "./graphGeometry";

type TeamRootNodeProps = {
  title: string;
  status: { text: string; tone: string };
  /** Its project's colour, or its bot's. */
  accent?: string;
  /** Its brief is open. */
  selected: boolean;
  x: number;
  y: number;
  dragging: boolean;
  ping: NodePing | undefined;
  onPointerDown: (event: ReactPointerEvent) => void;
  onClick: () => void;
  onHover: (hovering: boolean) => void;
};

const wash = (color: string, pct: number) => `color-mix(in oklab, ${color} ${pct}%, transparent)`;

/** The orchestrator itself, above its lead: where the user's messages leave from and the team's reports arrive. */
export function TeamRootNode({
  title,
  status,
  accent = "var(--color-muted-foreground)",
  selected,
  x,
  y,
  dragging,
  ping,
  onPointerDown,
  onClick,
  onHover,
}: TeamRootNodeProps) {
  return (
    <div
      className={cn("orchestrator-node-enter absolute", (dragging || ping) && "z-20")}
      style={{ left: x, top: y, width: NODE_W, height: NODE_H }}
      onPointerEnter={() => onHover(true)}
      onPointerLeave={() => onHover(false)}
    >
      {/* Below it: above is the edge of the canvas. */}
      <ArrivalPing ping={ping} below />
      <button
        type="button"
        title="Show the brief"
        aria-pressed={selected}
        onPointerDown={onPointerDown}
        onClick={onClick}
        className={cn(
          "flex size-full flex-col justify-center gap-0.5 rounded-lg border border-dashed px-3 text-left transition-shadow hover:border-primary/60 focus-ring",
          dragging ? "cursor-grabbing shadow-xl" : "cursor-pointer",
          selected && "ring-2 ring-primary/30"
        )}
        style={{
          background: `linear-gradient(${wash(accent, 9)}, ${wash(accent, 9)}), var(--color-card)`,
          borderColor: selected ? "var(--color-primary)" : wash(accent, 60),
        }}
      >
        <span className="font-mono text-micro uppercase tracking-[0.08em] text-muted-foreground">Orchestrator</span>
        <span className="max-w-full truncate text-xs font-semibold leading-tight text-foreground">{title}</span>
        <span className={cn("max-w-full truncate text-micro font-medium", status.tone)}>{status.text}</span>
      </button>
    </div>
  );
}
