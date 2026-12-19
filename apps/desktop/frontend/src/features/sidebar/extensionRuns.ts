import type { SessionInfo } from "../../store/types.ts";

/** Background runs by the extension that started them, in first-seen order. */
export function groupExtensionRuns(sessions: SessionInfo[]): Array<[string, SessionInfo[]]> {
  const byExtension = new Map<string, SessionInfo[]>();
  for (const s of sessions) {
    if (!s.background || !s.extensionId) continue;
    const list = byExtension.get(s.extensionId);
    if (list) list.push(s);
    else byExtension.set(s.extensionId, [s]);
  }
  return [...byExtension.entries()];
}
