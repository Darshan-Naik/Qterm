import { useMemo } from "react";
import { waitingCallIds } from "./toolCalls";
import type { ChatApproval, ChatItem } from "./types";

/** The calls held on a request to the user: the same set until which ones they are changes. */
export function useWaitingCalls(approvals: readonly ChatApproval[], items: readonly ChatItem[]): ReadonlySet<string> {
  const key = useMemo(() => waitingCallIds(approvals, items).join("\0"), [approvals, items]);
  return useMemo(() => new Set(key ? key.split("\0") : []), [key]);
}
