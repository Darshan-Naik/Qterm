import { ShieldAlert, X } from "lucide-react";
import { NotchActions } from "./NotchActions";
import { NotchIconButton } from "./NotchIconButton";
import { notchApi } from "./notchApi";
import type { NotchAlert } from "./types";

/** An approval still unanswered, in the open list. */
export function NotchApprovalCard({ alert }: { alert: NotchAlert }) {
  return (
    <div className="rounded-xl border border-status-waiting/25 bg-status-waiting/10 p-2.5">
      <div className="flex items-start gap-2">
        <ShieldAlert className="mt-0.5 size-3.5 shrink-0 text-status-waiting" />
        <button
          type="button"
          onClick={() => notchApi.open(alert.id)}
          className="min-w-0 flex-1 text-left data-[lit]:underline"
        >
          <span className="flex items-center gap-1.5">
            {alert.color ? <span className="size-1.5 shrink-0 rounded-full" style={{ background: alert.color }} /> : null}
            <span className="truncate text-[11.5px] font-medium text-white">{alert.title}</span>
          </span>
          {alert.body ? <span className="line-clamp-1 text-[11px] text-white/65">{alert.body}</span> : null}
        </button>
        <NotchIconButton small label="Dismiss" icon={X} onClick={() => notchApi.dismiss(alert.id)} />
      </div>
      <NotchActions alert={alert} />
    </div>
  );
}
