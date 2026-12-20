import { ArrowUpRight, Hand, Plus } from "lucide-react";
import { NotchActivityGroup } from "./NotchActivityGroup";
import { NotchBotChip } from "./NotchBotChip";
import { NotchHeaderButton } from "./NotchHeaderButton";
import { NotchPendingCard } from "./NotchPendingCard";
import { notchNewSession, openNotchTarget } from "./notchApi";
import { NOTCH_COLORS, NOTCH_HUB_WIDTH, hasActiveActivity, notchSize, summarizeActivity } from "./notchTokens";
import type { NotchSnapshot } from "./types";

const MAX_PENDING = 2;
const MAX_BOTS = 4;

const open = (sessionId: string) => void openNotchTarget(sessionId);

/** The open notch: what needs the user, what is running and done, and bots. */
export function NotchHub({ snapshot }: { snapshot: NotchSnapshot }) {
  const { display, activity, pendingAlerts, bots } = snapshot;
  const alertsOnly = snapshot.mode === "notifications";
  const notch = notchSize(display);
  const showSessions = alertsOnly ? activity.input.length > 0 : hasActiveActivity(activity);
  const showBots = !alertsOnly && bots.length > 0;
  const hasBody = pendingAlerts.length > 0 || showSessions || showBots;
  const dot =
    activity.input.length > 0 || pendingAlerts.length > 0
      ? NOTCH_COLORS.waiting
      : !alertsOnly && activity.running.length > 0
        ? NOTCH_COLORS.running
        : !alertsOnly && activity.done.length > 0
          ? NOTCH_COLORS.done
          : "rgba(255,255,255,0.35)";

  return (
    <div className="flex flex-col text-white" style={{ width: NOTCH_HUB_WIDTH }}>
      <div className="flex shrink-0 items-center justify-between px-3.5" style={{ height: notch.height }}>
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: dot }} />
          <span className="truncate text-[11px] font-medium text-white/75">
            {summarizeActivity(activity, alertsOnly)}
          </span>
        </div>
        <span className="shrink-0" style={{ width: notch.width }} aria-hidden />
        <div className="flex flex-1 items-center justify-end gap-1">
          {!alertsOnly ? (
            <NotchHeaderButton label="New session" onClick={() => void notchNewSession()}>
              <Plus className="size-3.5" />
            </NotchHeaderButton>
          ) : null}
          <NotchHeaderButton label="Open Qterm" onClick={() => void openNotchTarget()}>
            <ArrowUpRight className="size-3.5" />
          </NotchHeaderButton>
        </div>
      </div>

      {hasBody ? (
        <div className="flex flex-col gap-2.5 px-3 pb-3 pt-1.5">
          {pendingAlerts.length > 0 ? (
            <div className="flex flex-col gap-1.5">
              {pendingAlerts.slice(0, MAX_PENDING).map((alert) => (
                <NotchPendingCard key={alert.id} alert={alert} />
              ))}
            </div>
          ) : null}

          {showSessions ? (
            <div className="flex max-h-[178px] flex-col gap-1 overflow-y-auto pr-0.5">
              <NotchActivityGroup
                label={
                  <>
                    <Hand className="size-2.5" />
                    <span>Needs you</span>
                  </>
                }
                labelClassName="text-[#fbbf24]/80"
                rows={activity.input}
                tone="input"
                onOpen={open}
              />
              {!alertsOnly ? (
                <>
                  <NotchActivityGroup
                    label="Running"
                    labelClassName="text-[#93c5fd]/75"
                    rows={activity.running}
                    tone="running"
                    onOpen={open}
                  />
                  <NotchActivityGroup
                    label="Done"
                    labelClassName="text-[#34d399]/75"
                    rows={activity.done}
                    tone="done"
                    onOpen={open}
                  />
                </>
              ) : null}
            </div>
          ) : null}

          {showBots ? (
            <div
              className={`flex flex-wrap items-center gap-1.5 ${
                pendingAlerts.length > 0 || showSessions ? "border-t border-white/[0.08] pt-2" : ""
              }`}
            >
              {bots.slice(0, MAX_BOTS).map((bot) => (
                <NotchBotChip key={bot.id} bot={bot} onOpen={open} />
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
