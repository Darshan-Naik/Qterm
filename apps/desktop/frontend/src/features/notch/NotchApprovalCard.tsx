import { ShieldAlert, X } from "lucide-react";
import { NotchIconButton } from "./NotchIconButton";
import { NotchRequest } from "./NotchRequest";
import { notchApi } from "./notchApi";
import type { NotchAlert } from "./types";

/** An approval still unanswered, in the open list. */
export function NotchApprovalCard({ alert }: { alert: NotchAlert }) {
  return (
    <div className="rounded-lg border border-status-waiting/25 bg-status-waiting/10 p-2.5">
      <div className="flex items-center gap-2">
        <ShieldAlert className="size-3.5 shrink-0 text-status-waiting" />
        <button
          type="button"
          onClick={() => notchApi.open(alert.id)}
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left data-[lit]:underline"
        >
          {alert.color ? <span className="size-1.5 shrink-0 rounded-full" style={{ background: alert.color }} /> : null}
          <span className="truncate text-xs font-medium text-white">{alert.title}</span>
        </button>
        <NotchIconButton small label="Dismiss" icon={X} onClick={() => notchApi.dismiss(alert.id)} />
      </div>
      <div className="mt-1">
        <NotchRequest alert={alert} boxClassName="max-h-32" />
      </div>
    </div>
  );
}
