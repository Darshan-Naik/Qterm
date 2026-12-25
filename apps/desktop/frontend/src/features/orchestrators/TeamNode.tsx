import { useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import {
  ArrowUpRight,
  Compass,
  Cpu,
  Crown,
  Eye,
  FlaskConical,
  Layers,
  Wrench,
} from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ANIMATE_LOOK, AgentOrb } from "@/features/orb";
import { formatTime } from "@/lib/formatTime";
import { isWorkingAnim } from "@/lib/sessionAnim";
import { cn } from "@/lib/utils";
import type { AnimateState } from "@/store/ui";
import {
  NODE_H,
  NODE_W,
  messageKindColor,
  messageKindLabel,
  previewMessageBody,
  type OrchestratorMessageKind,
  type OrchestratorMessageRecord,
} from "./graphGeometry";
import type { OrchestratorMember } from "./useOrchestrators";

export type TeamCanvasMember = OrchestratorMember & {
  charter?: string;
  reportsTo?: string;
  writes?: boolean;
};

export type NodeStatusTone = "idle" | "working" | "waiting" | "done" | "released";

export type NodePing = {
  key: string;
  kind: OrchestratorMessageKind;
  fromLabel: string;
  preview: string;
};

export type NodeTrafficStats = {
  sent: number;
  received: number;
  last: OrchestratorMessageRecord | null;
};

export type ConnectRole = "source" | "eligible" | "target" | null;

export const STATUS_COLOR: Record<NodeStatusTone, string> = {
  idle: "var(--color-status-idle)",
  working: "var(--color-status-running)",
  waiting: "var(--color-status-waiting)",
  done: "var(--color-status-success)",
  released: "var(--color-status-idle)",
};

export function resolveMemberNodeStatus(
  state: string | undefined,
  anim: AnimateState | undefined
): { tone: NodeStatusTone; label: string } {
  if (state === "dismissed") return { tone: "released", label: "Released" };
  if (state === "blocked") return { tone: "waiting", label: "Blocked" };
  if (state === "waiting" || anim === "action_required") {
    return { tone: "waiting", label: "Needs you" };
  }
  if (isWorkingAnim(anim)) return { tone: "working", label: "Working" };
  if (state === "done" || anim === "task_complete") return { tone: "done", label: "Done" };
  return { tone: "idle", label: "Ready" };
}

function statusTint(tone: NodeStatusTone, pct: number): string {
  return `color-mix(in oklab, ${STATUS_COLOR[tone]} ${pct}%, transparent)`;
}

function RoleBadgeIcon({ role, className }: { role: string; className?: string }) {
  const key = role.toLowerCase();
  if (key === "lead") return <Crown className={className} />;
  if (key.includes("plan")) return <Compass className={className} />;
  if (key.includes("arch")) return <Layers className={className} />;
  if (key.includes("build") || key.includes("eng") || key.includes("dev")) {
    return <Wrench className={className} />;
  }
  if (key.includes("review")) return <Eye className={className} />;
  if (key.includes("test") || key.includes("qa")) return <FlaskConical className={className} />;
  return <Cpu className={className} />;
}

function connectRingClass(role: ConnectRole): string | false {
  if (role === "target") {
    return "ring-2 ring-primary shadow-[0_0_18px_-2px_var(--color-primary)]";
  }
  if (role === "eligible") {
    return "outline-dashed outline-1 outline-offset-2 outline-primary/50";
  }
  if (role === "source") {
    return "ring-2 ring-primary/60";
  }
  return false;
}

function RelayPort({
  onPointerDown,
  visible,
}: {
  onPointerDown: (event: ReactPointerEvent) => void;
  visible: boolean;
}) {
  return (
    <span
      role="button"
      tabIndex={-1}
      aria-label="Drag onto another member to relay a message"
      title="Drag onto another member to relay"
      onPointerDown={onPointerDown}
      className={cn(
        "absolute -right-[7px] top-1/2 z-20 flex size-3.5 -translate-y-1/2 cursor-crosshair items-center justify-center rounded-full border-[1.5px] border-primary bg-card shadow-xs transition-[opacity,transform] hover:scale-125",
        visible ? "opacity-100" : "opacity-0 group-hover/node:opacity-100"
      )}
    >
      <span className="size-1.5 rounded-full bg-primary" />
    </span>
  );
}

function ArrivalPing({ ping, below }: { ping: NodePing | undefined; below?: boolean }) {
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
          className="shrink-0 font-mono text-[8.5px] uppercase tracking-[0.08em]"
          style={{ color }}
        >
          {messageKindLabel(ping.kind)}
        </span>
        <span className="max-w-[10rem] shrink-0 truncate text-[10px] font-semibold text-foreground">
          {ping.fromLabel}
        </span>
        {ping.preview ? (
          <span className="min-w-0 truncate text-[10px] text-muted-foreground">
            {ping.preview}
          </span>
        ) : null}
      </span>
    </>
  );
}

export type TeamNodeProps = {
  member: TeamCanvasMember;
  displayName: string;
  roleLabel: string;
  roleDescription?: string;
  adapterName?: string;
  accent?: string;
  isLead: boolean;
  anim: AnimateState | undefined;
  selected: boolean;
  x: number;
  y: number;
  dragging: boolean;
  connect: ConnectRole;
  ping: NodePing | undefined;
  stats: NodeTrafficStats;
  hoverSuppressed: boolean;
  labelOf: (sessionId: string) => string;
  onPointerDown: (event: ReactPointerEvent) => void;
  onClick: () => void;
  onJumpToSession: () => void;
  onPortPointerDown?: (event: ReactPointerEvent) => void;
  onHover: (hovering: boolean) => void;
};

export function TeamNode({
  member,
  displayName,
  roleLabel,
  roleDescription,
  adapterName,
  accent,
  isLead,
  anim,
  selected,
  x,
  y,
  dragging,
  connect,
  ping,
  stats,
  hoverSuppressed,
  labelOf,
  onPointerDown,
  onClick,
  onJumpToSession,
  onPortPointerDown,
  onHover,
}: TeamNodeProps) {
  const [hover, setHover] = useState(false);
  const { tone, label: statusLabel } = resolveMemberNodeStatus(member.state, anim);
  const released = tone === "released";
  const working = tone === "working";
  const orbLook = anim && anim !== "none" ? ANIMATE_LOOK[anim] : undefined;
  const charterText = member.charter?.trim() || roleDescription?.trim() || "";
  const last = stats.last;

  return (
    <div
      className={cn("group/node orchestrator-node-enter absolute", (dragging || ping) && "z-20")}
      style={{ left: x, top: y, width: NODE_W, height: NODE_H }}
      onPointerEnter={() => onHover(true)}
      onPointerLeave={() => onHover(false)}
    >
      <ArrivalPing ping={ping} below={isLead} />

      {onPortPointerDown ? (
        <RelayPort
          onPointerDown={onPortPointerDown}
          visible={connect === "source"}
        />
      ) : null}

      <Tooltip open={hover && !hoverSuppressed && !connect} onOpenChange={setHover}>
        <TooltipTrigger asChild>
          <div
            role="button"
            tabIndex={0}
            aria-pressed={selected}
            onPointerDown={onPointerDown}
            onClick={onClick}
            onDoubleClick={(e) => {
              e.stopPropagation();
              onJumpToSession();
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onClick();
              }
            }}
            className={cn(
              "relative flex h-full w-full overflow-hidden rounded-lg border text-left transition-shadow",
              "hover:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              dragging ? "cursor-grabbing shadow-xl" : "cursor-pointer",
              selected && "ring-2 ring-primary/30",
              connectRingClass(connect),
              tone === "waiting" && "orchestrator-node-waiting",
              working && "shadow-[0_0_0_1px_color-mix(in_oklab,var(--color-status-running)_32%,transparent)]"
            )}
            style={{
              background: `linear-gradient(${statusTint(tone, released ? 4 : 9)}, ${statusTint(tone, released ? 4 : 9)}), var(--color-card)`,
              borderColor: selected
                ? "var(--color-primary)"
                : statusTint(tone, released ? 22 : working ? 62 : 44),
            }}
          >
            {/* Left status accent bar */}
            <span
              className={cn("w-[3px] shrink-0", released && "opacity-45")}
              style={{
                background:
                  isLead && accent && tone === "idle" ? accent : STATUS_COLOR[tone],
              }}
            />

            <span
              className={cn(
                "flex min-w-0 flex-1 flex-col justify-center gap-[2px] px-2.5 py-1.5",
                released && "opacity-55"
              )}
            >
              {/* Row 1: role badge + live status dot */}
              <span className="flex items-center gap-1.5">
                <span
                  className="flex shrink-0"
                  style={{
                    color:
                      isLead && accent && tone === "idle"
                        ? accent
                        : statusTint(tone, 80),
                  }}
                >
                  <RoleBadgeIcon role={member.role} className="size-3" />
                </span>
                <span className="truncate font-mono text-[8.5px] uppercase tracking-[0.08em] text-muted-foreground">
                  {roleLabel}
                </span>
                {member.writes === false && !isLead ? (
                  <span className="shrink-0 rounded-[3px] bg-secondary px-1 font-mono text-[7.5px] text-muted-foreground">
                    read-only
                  </span>
                ) : null}
                <span className="flex-1" />
                <span
                  className={cn(
                    "size-1.5 shrink-0 rounded-full",
                    working && "orchestrator-status-dot-live"
                  )}
                  style={{ background: STATUS_COLOR[tone] }}
                />
              </span>

              {/* Row 2: activity orb (when working) + member name */}
              <span className="flex items-center gap-1.5">
                {working && orbLook && !orbLook.still ? (
                  <AgentOrb
                    look={orbLook}
                    size={15}
                    className="-mx-[2px] -my-[2px] shrink-0"
                    color={accent ?? STATUS_COLOR[tone]}
                  />
                ) : null}
                <span className="truncate text-[12px] font-semibold leading-tight text-foreground">
                  {displayName}
                </span>
              </span>

              {/* Row 3: live status label + adapter + jump action */}
              <span className="flex items-center gap-1.5">
                <span
                  className="truncate text-[9.5px] font-medium"
                  style={{ color: statusTint(tone, 90) }}
                >
                  {statusLabel}
                  {adapterName ? ` · ${adapterName}` : ""}
                </span>
                <span className="flex-1" />
                <button
                  type="button"
                  aria-label={`Jump to ${displayName} session`}
                  title="Jump to session"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onJumpToSession();
                  }}
                  className="inline-flex size-4 shrink-0 items-center justify-center rounded text-muted-foreground opacity-0 transition-opacity hover:bg-accent hover:text-foreground focus-visible:opacity-100 group-hover/node:opacity-100"
                >
                  <ArrowUpRight className="size-3" />
                </button>
              </span>
            </span>
          </div>
        </TooltipTrigger>

        <TooltipContent side="right" sideOffset={10} className="w-[270px] px-3 py-2.5">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-1.5">
              <span
                className="size-1.5 shrink-0 rounded-full"
                style={{ background: STATUS_COLOR[tone] }}
              />
              <span className="truncate text-[12px] font-semibold text-foreground">
                {displayName}
              </span>
              <span className="ml-auto shrink-0 font-mono text-[8.5px] uppercase tracking-[0.08em] text-muted-foreground">
                {roleLabel}
              </span>
            </div>

            {charterText ? (
              <p className="line-clamp-4 text-[11px] leading-snug text-muted-foreground">
                {charterText}
              </p>
            ) : null}

            <div className="flex items-center gap-3 font-mono text-[9.5px] text-muted-foreground">
              <span>↑ {stats.sent} sent</span>
              <span>↓ {stats.received} received</span>
              {adapterName ? <span className="ml-auto truncate">{adapterName}</span> : null}
            </div>

            {last ? (
              <div className="flex flex-col gap-0.5 border-t border-border/60 pt-1.5">
                <div className="flex items-center gap-1.5 text-[9.5px]">
                  <span
                    className="font-mono uppercase tracking-[0.08em]"
                    style={{ color: messageKindColor(last.kind) }}
                  >
                    {messageKindLabel(last.kind)}
                  </span>
                  <span className="truncate text-muted-foreground">
                    {last.fromSessionId === member.sessionId
                      ? `to ${last.toName || labelOf(last.toSessionId)}`
                      : `from ${last.fromName || (last.fromSessionId ? labelOf(last.fromSessionId) : "You")}`}
                    {" · "}
                    {formatTime(last.ts)}
                  </span>
                </div>
                <p className="line-clamp-2 text-[11px] leading-snug text-foreground/90">
                  {previewMessageBody(last.body, 160)}
                </p>
              </div>
            ) : null}
          </div>
        </TooltipContent>
      </Tooltip>
    </div>
  );
}

export default TeamNode;
