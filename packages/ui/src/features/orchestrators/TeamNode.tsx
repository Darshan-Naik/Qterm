import { useState, type PointerEvent as ReactPointerEvent } from "react";
import { ArrowUpRight } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ANIMATE_LOOK, AgentOrb } from "@/features/orb";
import { RoleIcon } from "@/features/settings/roles/RoleIcon";
import { formatTime } from "@/lib/formatTime";
import { cn } from "@/lib/utils";
import { ArrivalPing, type NodePing } from "./ArrivalPing";
import {
  NODE_H,
  NODE_W,
  messageKindColor,
  messageKindLabel,
  previewMessageBody,
  type OrchestratorMessageRecord,
} from "./graphGeometry";
import { STATUS_COLOR, type MemberTone } from "./memberStatus";
import type { Team } from "./team";
import { useMemberStatus } from "./useMemberStatus";
import type { OrchestratorMember } from "./useOrchestrators";

export type TeamCanvasMember = OrchestratorMember & {
  charter?: string;
  reportsTo?: string;
  writes?: boolean;
};

export type NodeTrafficStats = {
  sent: number;
  received: number;
  last: OrchestratorMessageRecord | null;
};

export type ConnectRole = "source" | "eligible" | "target" | null;

function statusTint(tone: MemberTone, pct: number): string {
  return `color-mix(in oklab, ${STATUS_COLOR[tone]} ${pct}%, transparent)`;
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

export type TeamNodeProps = {
  member: TeamCanvasMember;
  team: Team<TeamCanvasMember>;
  displayName: string;
  roleLabel: string;
  roleIcon?: string;
  roleDescription?: string;
  adapterName?: string;
  accent?: string;
  isLead: boolean;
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
  team,
  displayName,
  roleLabel,
  roleIcon,
  roleDescription,
  adapterName,
  accent,
  isLead,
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
  const { tone, label: statusLabel, anim } = useMemberStatus(team, member);
  const released = tone === "released";
  const working = tone === "working";
  const orbLook = anim !== "none" ? ANIMATE_LOOK[anim] : undefined;
  const charterText = member.charter?.trim() || roleDescription?.trim() || "";
  const last = stats.last;

  return (
    <div
      className={cn("group/node orchestrator-node-enter absolute", (dragging || ping) && "z-20")}
      style={{ left: x, top: y, width: NODE_W, height: NODE_H }}
      onPointerEnter={() => onHover(true)}
      onPointerLeave={() => onHover(false)}
    >
      <ArrivalPing ping={ping} />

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
              "hover:border-primary/60 focus-ring",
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
                  <RoleIcon role={{ name: member.role, icon: roleIcon }} className="size-3" />
                </span>
                <span className="truncate font-mono text-micro uppercase tracking-[0.08em] text-muted-foreground">
                  {roleLabel}
                </span>
                {!member.writes && !isLead ? (
                  <span className="shrink-0 rounded-[3px] bg-secondary px-1 font-mono text-tiny text-muted-foreground">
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
                <span className="truncate text-xs font-semibold leading-tight text-foreground">
                  {displayName}
                </span>
              </span>

              {/* Row 3: live status label + adapter + jump action */}
              <span className="flex items-center gap-1.5">
                <span
                  className="truncate text-micro font-medium"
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
                  className="inline-flex size-4 shrink-0 items-center justify-center rounded text-muted-foreground opacity-0 transition-opacity hover:bg-hover hover:text-foreground focus-visible:opacity-100 group-hover/node:opacity-100"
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
              <span className="truncate text-xs font-semibold text-foreground">
                {displayName}
              </span>
              <span className="ml-auto shrink-0 font-mono text-micro uppercase tracking-[0.08em] text-muted-foreground">
                {roleLabel}
              </span>
            </div>

            <span className="text-micro font-medium" style={{ color: statusTint(tone, 90) }}>
              {statusLabel}
            </span>

            {charterText ? (
              <p className="line-clamp-4 text-meta leading-snug text-muted-foreground">
                {charterText}
              </p>
            ) : null}

            <div className="flex items-center gap-3 font-mono text-micro text-muted-foreground">
              <span>↑ {stats.sent} sent</span>
              <span>↓ {stats.received} received</span>
              {adapterName ? <span className="ml-auto truncate">{adapterName}</span> : null}
            </div>

            {last ? (
              <div className="flex flex-col gap-0.5 border-t border-border/60 pt-1.5">
                <div className="flex items-center gap-1.5 text-micro">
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
                <p className="line-clamp-2 text-meta leading-snug text-foreground/90">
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
