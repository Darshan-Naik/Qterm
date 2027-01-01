import { ApprovalView } from "@/features/approvals/ApprovalView";
import { NotchActions } from "./NotchActions";
import type { NotchAlert } from "./types";

type NotchRequestProps = { alert: NotchAlert; waiting?: number; boxClassName?: string };

/** What the agent asks to do, as the chat shows it, with its answers. */
export function NotchRequest({ alert, waiting = 1, boxClassName = "max-h-64" }: NotchRequestProps) {
  if (!alert.request) return null;
  return (
    <div className="text-xs text-foreground">
      <ApprovalView
        // Another request is another view: it starts closed.
        key={alert.request.id}
        compact
        approval={alert.request}
        boxClassName={boxClassName}
        actions={
          <div className="ml-auto flex items-center gap-3">
            {waiting > 1 ? <span className="text-meta text-white/70">{waiting} waiting</span> : null}
            <NotchActions alert={alert} />
          </div>
        }
      />
    </div>
  );
}
