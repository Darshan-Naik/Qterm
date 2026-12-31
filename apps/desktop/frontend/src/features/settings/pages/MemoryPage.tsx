import { useEffect, useState } from "react";
import { AnimatePresence } from "motion/react";
import { invalidateQuery, useQuery } from "qortex-query-react";
import { Button } from "@/components/ui/button";
import { DelayedLoading } from "@/components/ui/delayed-loading";
import { BotFace } from "@/features/bots/BotFace";
import { AgentIcon } from "@/features/sidebar/AgentIcon";
import { useAgentAdapters } from "@/hooks/useAgentAdapters";
import { errorMessage } from "@/lib/errorMessage";
import { useBots } from "@/queries";
import { MemoryOverview } from "../../../../wailsjs/go/main/App";
import { SettingsGroup } from "../ui/SettingsGroup";
import { MemoryEditor, type MemoryOf } from "./MemoryEditor";
import { MemoryRow } from "./MemoryRow";

// Agents, and the user in an editor, change these files outside the app.
const KEY = ["agent-memory"] as const;
const REFRESH_MS = 60_000;

/** Settings › Memory: the one file each agent and bot reads whenever it starts. */
export function MemoryPage() {
  const { data: files, error } = useQuery(KEY, {
    fetcher: async () => (await MemoryOverview()) ?? [],
    refetchOnSubscribe: "always",
    persist: true,
  });
  const inUse = useAgentAdapters();
  const bots = useBots().data ?? [];
  const [editing, setEditing] = useState<MemoryOf | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => !document.hidden && invalidateQuery(KEY), REFRESH_MS);
    return () => window.clearInterval(timer);
  }, []);

  // Only the agents a picker would offer.
  const agents = (files ?? []).flatMap((file) => {
    const agent = inUse.find((a) => a.id === file.adapterId);
    return agent ? [{ ...file, name: agent.name }] : [];
  });

  return (
    <>
      <SettingsGroup title="Agents">
        {!files && error ? (
          <div className="flex items-center justify-between gap-3 px-5 py-3.5 text-xs">
            <p className="text-destructive">{errorMessage(error, "Couldn’t read the memory files.")}</p>
            <Button variant="outline" size="sm" onClick={() => invalidateQuery(KEY)}>
              Retry
            </Button>
          </div>
        ) : !files ? (
          <DelayedLoading label="Reading what the agents keep…" className="min-h-16" />
        ) : agents.length === 0 ? (
          <p className="px-5 py-6 text-center text-xs text-muted-foreground">None of the agents in use has a memory file.</p>
        ) : (
          agents.map((file) => (
            <MemoryRow
              key={file.adapterId}
              mark={<AgentIcon agent={file.adapterId} className="size-4 shrink-0" />}
              name={file.name}
              where={file.path}
              written={file.exists}
              onEdit={() => setEditing({ kind: "agent", id: file.adapterId, name: file.name, where: file.path })}
            />
          ))
        )}
      </SettingsGroup>

      {bots.length > 0 ? (
        <SettingsGroup title="Bots">
          {bots.map((bot) => (
            <MemoryRow
              key={bot.id}
              mark={<BotFace bot={bot} size={18} className="shrink-0" />}
              name={bot.name}
              where="MEMORY.md in its own folder"
              written
              onEdit={() => setEditing({ kind: "bot", id: bot.id, name: bot.name, where: "MEMORY.md in its own folder" })}
            />
          ))}
        </SettingsGroup>
      ) : null}

      <AnimatePresence>
        {editing ? <MemoryEditor of={editing} onClose={() => setEditing(null)} onSaved={() => invalidateQuery(KEY)} /> : null}
      </AnimatePresence>
    </>
  );
}
