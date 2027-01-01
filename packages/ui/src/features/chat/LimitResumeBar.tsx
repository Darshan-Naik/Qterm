import { useEffect, useState } from "react";
import { Hourglass } from "lucide-react";
import { toast } from "sonner";
import { ContinueOnAccount } from "@/features/agent-accounts";
import { errorMessage } from "@/lib/errorMessage";
import { formatTime } from "@/lib/formatTime";
import { useUI } from "@/store/ui";
import { ChatResumeNow, ChatSetAutoContinue } from "../../../wailsjs/go/main/App";

const ACTION = "shrink-0 rounded-md px-1.5 py-0.5 transition-colors focus-ring hover:bg-hover";

/**
 * Over the message box while the agent waits for its usage limit to reset. The
 * notice that offered it scrolls away; this stays, as does the way out.
 */
export function LimitResumeBar({ sessionId, readOnly }: { sessionId: string; readOnly?: boolean }) {
  const wait = useUI((s) => s.sessions.find((x) => x.id === sessionId)?.limitResume);
  const [, look] = useState(0);
  // So the time gives way once it has come.
  useEffect(() => {
    if (!wait) return;
    const timer = window.setTimeout(() => look((n) => n + 1), Math.max(0, wait.at - Date.now()) + 500);
    return () => window.clearTimeout(timer);
  }, [wait]);
  if (!wait) return null;
  const run = (what: Promise<unknown>) =>
    void what.catch((e) => toast.error(errorMessage(e, "Couldn't change that")));
  return (
    <div className="mb-2 flex items-center gap-2 rounded-lg border border-status-waiting/35 bg-status-waiting/5 px-3 py-1.5 text-sm">
      <Hourglass className="size-3.5 shrink-0 text-status-waiting" />
      <span className="min-w-0 flex-1 truncate">
        {wait.at > Date.now() ? `Usage limit reached. Continues ${formatTime(wait.at)}.` : "The limit has reset. Continuing…"}
      </span>
      {readOnly ? null : (
        <>
          <ContinueOnAccount sessionId={sessionId} className={`${ACTION} max-w-56 font-medium text-foreground`} />
          <button
            type="button"
            onClick={() => run(ChatResumeNow(sessionId))}
            title="If you added credits or changed plans"
            className={`${ACTION} font-medium text-foreground`}
          >
            Try now
          </button>
          <button
            type="button"
            onClick={() => run(ChatSetAutoContinue(sessionId, wait.itemId ?? "", false))}
            className={`${ACTION} text-muted-foreground hover:text-foreground`}
          >
            Cancel
          </button>
        </>
      )}
    </div>
  );
}
