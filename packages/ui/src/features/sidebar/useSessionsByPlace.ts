import { useMemo } from "react";
import { inBotSpace } from "@/lib/botSpace";
import { isPanelTerminal } from "@/lib/terminalDrawerState";
import { useUI } from "@/store/ui";
import { THIS_MAC_KEY } from "./projectBuckets";

const NONE: readonly string[] = [];

/** The user's sessions on each computer, by the section of the sidebar they are in. */
export function useSessionsByPlace(): (sectionKey: string) => readonly string[] {
  const sessions = useUI((s) => s.sessions);
  const projects = useUI((s) => s.projects);
  return useMemo(() => {
    const placeOf = new Map(projects.map((p) => [p.id, p.machine ? p.groupId || "" : THIS_MAC_KEY]));
    const out = new Map<string, string[]>();
    for (const s of sessions) {
      if (inBotSpace(s) || isPanelTerminal(s)) continue;
      const place = placeOf.get(s.projectId) ?? THIS_MAC_KEY;
      const list = out.get(place);
      if (list) list.push(s.id);
      else out.set(place, [s.id]);
    }
    return (key: string) => out.get(key) ?? NONE;
  }, [sessions, projects]);
}
