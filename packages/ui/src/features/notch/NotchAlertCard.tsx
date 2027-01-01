import { X } from "lucide-react";
import { formatClock12 } from "@/features/schedules/format";
import { NotchActions } from "./NotchActions";
import { NotchAlertGlyph } from "./NotchAlertGlyph";
import { NotchIconButton } from "./NotchIconButton";
import { NotchProject } from "./NotchProject";
import { NotchReply } from "./NotchReply";
import { NotchRequest } from "./NotchRequest";
import { NotchStrip } from "./NotchStrip";
import { notchApi } from "./notchApi";
import { ALERT_WIDTH, KIND_COLOR } from "./notchView";
import { dropDraft, letDraftGo } from "./replyDrafts";
import type { Housing, NotchAlert } from "./types";

type NotchAlertCardProps = {
  displayId: number;
  housing: Housing;
  alert: NotchAlert;
  /** Being read or replied to: the time it has left stands still. */
  held: boolean;
  /** Approvals waiting in all, this one included. */
  waiting: number;
};

/** One alert blooming out of the notch. Clicking it opens what it is about. */
export function NotchAlertCard({ displayId, housing, alert, held, waiting }: NotchAlertCardProps) {
  return (
    <div className="flex flex-col text-white" style={{ width: ALERT_WIDTH }}>
      <NotchStrip
        housing={housing}
        left={
          <>
            <NotchAlertGlyph kind={alert.kind} />
            <NotchProject name={alert.project} color={alert.color} className="font-medium text-white/70" />
          </>
        }
        right={
          <>
            <span className="truncate text-meta tabular-nums text-white/45">{formatClock12(alert.createdAt)}</span>
            <NotchIconButton
              small
              label="Dismiss"
              icon={X}
              onClick={() => {
                dropDraft(alert);
                notchApi.dismiss(alert.id);
              }}
            />
          </>
        }
      />
      <div className="px-3.5 pb-3 pt-1">
        <button
          type="button"
          onClick={() => {
            letDraftGo(alert);
            notchApi.open(alert.id);
          }}
          className="-mx-1.5 flex w-[calc(100%+0.75rem)] flex-col gap-0.5 rounded-lg px-1.5 py-1 text-left transition-colors data-[lit]:bg-white/10"
        >
          <span className="w-full truncate text-sm font-medium leading-[17px]">{alert.title}</span>
          {alert.body && !alert.request ? <span className="line-clamp-2 text-xs leading-4 text-white/65">{alert.body}</span> : null}
        </button>
        {alert.reply ? <NotchReply displayId={displayId} alert={alert} /> : null}
        {alert.request ? (
          <NotchRequest alert={alert} waiting={waiting} />
        ) : (
          <div className="mt-2 empty:hidden">
            <NotchActions alert={alert} />
          </div>
        )}
      </div>
      {alert.durationMs > 0 ? (
        <div className="notch-countdown h-0.5 w-full overflow-hidden bg-white/5">
          <div
            key={alert.id}
            className="h-full origin-left opacity-75"
            style={{
              background: KIND_COLOR[alert.kind],
              animation: `notch-countdown ${alert.durationMs}ms linear forwards`,
              animationPlayState: held ? "paused" : "running",
            }}
          />
        </div>
      ) : null}
    </div>
  );
}
