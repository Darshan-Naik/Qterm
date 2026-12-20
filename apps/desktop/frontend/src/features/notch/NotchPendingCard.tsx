import { ShieldAlert } from "lucide-react";
import { NotchActionButtons } from "./NotchActionButtons";
import { NotchDismissButton } from "./NotchDismissButton";
import { dismissNotchAlert, runNotchAlertAction } from "./notchApi";
import { NOTCH_COLORS } from "./notchTokens";
import type { NotchAlert } from "./types";

/** An approval still waiting, answerable from the hub. */
export function NotchPendingCard({ alert }: { alert: NotchAlert }) {
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-[#f59e0b]/25 bg-[#f59e0b]/[0.08] p-2.5">
      <div className="flex items-start gap-2">
        <ShieldAlert className="mt-0.5 size-3.5 shrink-0" style={{ color: NOTCH_COLORS.waitingText }} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            {alert.color ? (
              <span className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: alert.color }} />
            ) : null}
            <span className="truncate text-[11.5px] font-medium text-white">{alert.title}</span>
          </div>
          {alert.body ? <p className="mt-0.5 line-clamp-1 text-[11px] text-white/65">{alert.body}</p> : null}
        </div>
        <NotchDismissButton onDismiss={() => void dismissNotchAlert(alert.id)} />
      </div>
      <NotchActionButtons
        size="sm"
        actions={alert.actions ?? []}
        onAction={(actionId) => void runNotchAlertAction(alert.id, actionId)}
      />
    </div>
  );
}
