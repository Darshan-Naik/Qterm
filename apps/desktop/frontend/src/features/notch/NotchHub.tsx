import { ArrowUpRight, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { NotchApprovalCard } from "./NotchApprovalCard";
import { NotchBotChip } from "./NotchBotChip";
import { NotchIconButton } from "./NotchIconButton";
import { NotchOrb } from "./NotchOrb";
import { NotchSessionRow } from "./NotchSessionRow";
import { NotchStrip } from "./NotchStrip";
import { notchApi } from "./notchApi";
import { headline, HUB_WIDTH, hubGroups, summary, TONE_COLOR } from "./notchView";
import type { NotchSnapshot } from "./types";

const MAX_APPROVALS = 2;
const MAX_ROWS = 5;
const MAX_BOTS = 4;

/** The open island: approvals to answer, every agent at work, and the bots. */
export function NotchHub({ snap }: { snap: NotchSnapshot }) {
  const head = headline(snap);
  const groups = hubGroups(snap);
  const all = snap.mode === "always";
  const bots = all ? snap.bots.slice(0, MAX_BOTS) : [];
  const above = snap.pending.length > 0 || groups.length > 0;
  return (
    <div className="flex flex-col text-white" style={{ width: HUB_WIDTH }}>
      <NotchStrip
        housing={snap.housing}
        left={
          <>
            <NotchOrb tone={head?.tone ?? "idle"} color={head?.color ?? "rgb(255 255 255 / 0.35)"} size={14} />
            <span className="truncate text-[11px] font-medium text-white/75">{summary(snap)}</span>
          </>
        }
        right={
          <>
            {all ? <NotchIconButton label="New session" icon={Plus} onClick={notchApi.newSession} /> : null}
            <NotchIconButton label="Open Qterm" icon={ArrowUpRight} onClick={() => notchApi.openSession()} />
          </>
        }
      />
      {above || bots.length > 0 ? (
        <div className="flex flex-col gap-2 px-3 pb-3 pt-1.5">
          {snap.pending.slice(0, MAX_APPROVALS).map((alert) => (
            <NotchApprovalCard key={alert.id} alert={alert} />
          ))}
          {groups.length > 0 ? (
            <div className="flex max-h-52 flex-col gap-1 overflow-y-auto">
              {groups.map((group) => (
                <div key={group.key}>
                  <div className="px-2 py-0.5 text-[10.5px] font-medium" style={{ color: TONE_COLOR[group.tone] }}>
                    {group.label}
                  </div>
                  {snap.activity[group.key].slice(0, MAX_ROWS).map((row) => (
                    <NotchSessionRow key={row.sessionId} row={row} tone={group.tone} />
                  ))}
                </div>
              ))}
            </div>
          ) : null}
          {bots.length > 0 ? (
            <div className={cn("flex flex-wrap gap-1.5", above && "border-t border-white/10 pt-2")}>
              {bots.map((bot) => (
                <NotchBotChip key={bot.id} bot={bot} />
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
