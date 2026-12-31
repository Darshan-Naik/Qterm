import { useMemo } from "react";
import { LiveBotFace } from "@/features/bots/LiveBotFace";
import type { BotRowData } from "@/features/bots/types";
import { fuzzySearch, type FuzzyKey } from "@/lib/fuzzy";
import { focusSession } from "@/lib/sessions";
import { CrumbEmpty } from "./CrumbEmpty";
import { CrumbItem } from "./CrumbItem";
import { useBotSpace } from "@/hooks/useBotSpace";

const KEYS: readonly FuzzyKey<BotRowData>[] = [{ text: (b) => b.name }, { text: (b) => b.purpose, weight: 0.5 }];

export function CrumbBots({
  query,
  currentId,
  onPicked,
}: {
  query: string;
  currentId: string;
  onPicked: () => void;
}) {
  const { bots } = useBotSpace();
  const hits = useMemo(() => fuzzySearch(query, bots, { keys: KEYS }), [query, bots]);

  if (hits.length === 0) return <CrumbEmpty>No matching bots</CrumbEmpty>;
  return hits.map(({ item, indexes }) => (
    <CrumbItem
      key={item.id}
      id={item.id}
      name={item.name}
      indexes={indexes[0]}
      icon={<LiveBotFace bot={item} size={16} />}
      current={item.id === currentId}
      onPick={() => {
        onPicked();
        void focusSession(item.sessionId);
      }}
    />
  ));
}
