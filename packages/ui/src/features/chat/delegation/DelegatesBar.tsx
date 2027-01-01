import { useEffect, useMemo, useState } from "react";
import { useUI } from "@/store/ui";
import { DelegateApprovals } from "./DelegateApprovals";
import { DelegatePill } from "./DelegatePill";

/**
 * How long a finished task stays in the strip: long enough to look at what it
 * came to. After that it is in the sidebar, under this session.
 */
const LINGER_MS = 10 * 60_000;

/**
 * The work this session delegated, over its message box: the cards that started
 * it scroll away with the conversation, and it has to stay in reach while it
 * runs. A question one of them has for the user is asked here too.
 */
export function DelegatesBar({
  sessionId,
  openId,
  onOpen,
}: {
  sessionId: string;
  /** The one open beside the conversation. */
  openId: string | null;
  onOpen: (sessionId: string) => void;
}) {
  const sessions = useUI((s) => s.sessions);
  const [now, setNow] = useState(() => Date.now());
  const shown = useMemo(
    () =>
      sessions.filter(
        ({ delegated: d }) => d?.by === sessionId && (d.status === "working" || now - (d.endedAt ?? 0) < LINGER_MS)
      ),
    [sessions, sessionId, now]
  );
  // Looked at again when the next one is due to go.
  const nextGone = Math.min(...shown.flatMap(({ delegated: d }) => (d?.endedAt ? [d.endedAt + LINGER_MS] : [])));
  useEffect(() => {
    if (!Number.isFinite(nextGone)) return;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(0, nextGone - Date.now()) + 100);
    return () => window.clearTimeout(timer);
  }, [nextGone]);

  if (shown.length === 0) return null;
  return (
    <>
      {shown
        // Not beside its own conversation, which asks it already.
        .filter((s) => s.id !== openId)
        .map((s) => (
          <DelegateApprovals key={s.id} session={s} />
        ))}
      <div role="group" aria-label="Delegated tasks" className="mb-2 flex flex-wrap gap-1.5">
        {shown.map((s) => (
          <DelegatePill key={s.id} session={s} active={s.id === openId} onOpen={() => onOpen(s.id)} />
        ))}
      </div>
    </>
  );
}
