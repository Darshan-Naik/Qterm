import { useMemo } from "react";
import { LiveBotFace } from "@/features/bots/LiveBotFace";
import type { BotRowData } from "@/features/bots/types";
import { AgentIcon } from "@/features/sidebar/AgentIcon";
import { formatAge } from "@/features/sidebar/sidebarStatus";
import { botSessionIds } from "@/lib/botSpace";
import { fuzzySearch, type FuzzyKey } from "@/lib/fuzzy";
import { listedSessions } from "@/lib/listedSession";
import { focusSession, isUnbound } from "@/lib/sessions";
import { useUI, type SessionInfo } from "@/store/ui";
import { CrumbEmpty } from "./CrumbEmpty";
import { CrumbItem } from "./CrumbItem";
import { useBotSpace } from "@/hooks/useBotSpace";

const KEYS: readonly FuzzyKey<SessionInfo>[] = [{ text: (s) => s.name }];

/** The sessions of a project (Home's without one) or of a bot's space, last active first. */
export function CrumbSessions({
  query,
  projectId,
  bot,
  onPicked,
}: {
  query: string;
  projectId: string | undefined;
  bot: BotRowData | undefined;
  onPicked: () => void;
}) {
  const space = useBotSpace();
  const activityAt = useUI((s) => s.sessionActivityAt);
  const focusedId = useUI((s) => s.focusedSessionId);
  const at = (s: SessionInfo) => activityAt[s.id] || Date.parse(s.createdAt ?? "") || 0;

  const listed = useMemo(() => {
    const inBot = bot && botSessionIds(bot, space);
    const own = inBot
      ? space.sessions.filter((s) => inBot.has(s.id))
      : listedSessions(space.sessions as SessionInfo[]).filter((s) =>
          projectId ? s.projectId === projectId : isUnbound(s.projectId)
        );
    return (own as SessionInfo[]).toSorted((a, b) => at(b) - at(a));
    // Ordered as the menu opened: a status change under the pointer moves nothing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [space, projectId, bot]);
  const hits = useMemo(() => fuzzySearch(query, listed, { keys: KEYS }), [query, listed]);

  if (hits.length === 0) return <CrumbEmpty>{listed.length ? "No matching sessions" : "No sessions yet"}</CrumbEmpty>;
  const now = Date.now();
  return hits.map(({ item, indexes }) => (
    <CrumbItem
      key={item.id}
      id={item.id}
      name={item.name}
      indexes={indexes[0]}
      icon={
        bot && item.id === bot.sessionId ? (
          <LiveBotFace bot={bot} size={16} />
        ) : (
          <AgentIcon agent={item.adapterId || item.agentCli || undefined} className="size-3.5 shrink-0" />
        )
      }
      detail={formatAge(at(item), now)}
      current={item.id === focusedId}
      onPick={() => {
        onPicked();
        void focusSession(item.id, { mode: "preview" });
      }}
    />
  ));
}
