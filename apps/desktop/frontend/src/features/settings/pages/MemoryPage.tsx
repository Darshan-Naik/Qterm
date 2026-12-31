import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  BotMemoryRead,
  BotMemoryWrite,
  ListAgentCLIs,
  ListBots,
  MemoryOverview,
  MemoryRead,
  MemoryWrite,
} from "../../../../wailsjs/go/main/App";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAgentAdapters } from "@/hooks/useAgentAdapters";
import { useUnsavedWork } from "@/hooks/useUnsavedWork";
import { AgentIcon } from "@/features/sidebar/AgentIcon";
import { PageTitle } from "../ui/PageTitle";
import { SettingCard } from "../ui/SettingCard";
import { SettingRow } from "../ui/SettingRow";
import { SectionLabel } from "../ui/SectionLabel";

type AgentMemory = { adapterId: string; path: string; exists: boolean };
type BotRow = { id: string; name: string };
type CLI = { id: string; name: string };

export function MemoryPage() {
  const [files, setFiles] = useState<AgentMemory[]>([]);
  const inUse = useAgentAdapters();
  const [bots, setBots] = useState<BotRow[]>([]);
  const [clis, setClis] = useState<CLI[]>([]);
  const [editingAgent, setEditingAgent] = useState<AgentMemory | null>(null);
  const [editingBot, setEditingBot] = useState<BotRow | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [version, setVersion] = useState("");
  const [saving, setSaving] = useState(false);
  useUnsavedWork("memory", !!editingAgent || !!editingBot);

  const refresh = useCallback(() => {
    void MemoryOverview()
      .then((list) => setFiles(((list as AgentMemory[]) || []).slice()))
      .catch(() => {});
    void ListBots()
      .then((list) => setBots(((list as BotRow[]) || []).slice()))
      .catch(() => {});
    void ListAgentCLIs()
      .then((list) => setClis(((list as CLI[]) || []).slice()))
      .catch(() => {});
  }, []);

  useEffect(() => {
    refresh();
    const t = window.setInterval(() => {
      if (!document.hidden) refresh();
    }, 60_000);
    return () => window.clearInterval(t);
  }, [refresh]);

  useEffect(() => {
    let cancelled = false;
    setText(null);
    setVersion("");
    if (editingAgent) {
      void MemoryRead(editingAgent.adapterId)
        .then((read) => {
          if (!cancelled) {
            setText(read?.text ?? "");
            setVersion(read?.version ?? "");
          }
        })
        .catch(() => {
          if (!cancelled) {
            toast.error("Could not read memory file");
            setText("");
          }
        });
      return () => {
        cancelled = true;
      };
    }
    if (editingBot) {
      void BotMemoryRead(editingBot.id)
        .then((read) => {
          if (!cancelled) {
            setText(read?.text ?? "");
            setVersion(read?.version ?? "");
          }
        })
        .catch(() => {
          if (!cancelled) {
            toast.error("Could not read bot memory");
            setText("");
          }
        });
      return () => {
        cancelled = true;
      };
    }
    return undefined;
  }, [editingAgent, editingBot]);

  // Only the agents a picker would offer.
  const agents = files.filter((m) => inUse.some((a) => a.id === m.adapterId));
  const nameOf = (adapterId: string) =>
    clis.find((c) => c.id === adapterId)?.name || adapterId;

  const save = async () => {
    if (text === null) return;
    setSaving(true);
    try {
      if (editingAgent) {
        const result = (await MemoryWrite(editingAgent.adapterId, text, version)) as {
          ok: boolean;
          error?: string;
        };
        if (!result.ok) {
          toast.error(result.error || "Could not save memory");
          return;
        }
        toast.success("Memory saved");
        setEditingAgent(null);
      } else if (editingBot) {
        const result = (await BotMemoryWrite(editingBot.id, text, version)) as {
          ok: boolean;
          error?: string;
        };
        if (!result.ok) {
          toast.error(result.error || "Could not save memory");
          return;
        }
        toast.success("Memory saved");
        setEditingBot(null);
      }
      refresh();
    } catch (e) {
      toast.error(String((e as { message?: string })?.message || e || "Could not save memory"));
    } finally {
      setSaving(false);
    }
  };

  const editorOpen = editingAgent !== null || editingBot !== null;
  const editorTitle = editingAgent
    ? `${nameOf(editingAgent.adapterId)} memory`
    : editingBot
      ? `${editingBot.name} memory`
      : "Memory";
  const editorDesc = editingAgent
    ? editingAgent.path
    : editingBot
      ? `Standing notes for ${editingBot.name}`
      : "";

  return (
    <div>
      <PageTitle>Memory</PageTitle>
      <p className="mb-6 text-sm leading-snug text-muted-foreground">
        Standing notes each agent reads when a session starts. Edit them here; only that agent uses
        its own file.
      </p>

      <SectionLabel>Agent memory</SectionLabel>
      <SettingCard>
        {agents.length === 0 ? (
          <div className="px-4 py-3.5 text-sm text-muted-foreground">No agent memory files yet.</div>
        ) : (
          agents.map((memory) => (
            <SettingRow
              key={memory.adapterId}
              title={
                <span className="inline-flex items-center gap-2">
                  <AgentIcon agent={memory.adapterId} className="size-3.5" />
                  {nameOf(memory.adapterId)}
                </span>
              }
              description={
                memory.exists ? memory.path : "Not written yet"
              }
              control={
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 px-2.5 text-xs"
                  onClick={() => {
                    setEditingBot(null);
                    setEditingAgent(memory);
                  }}
                >
                  {memory.exists ? "Edit" : "Write"}
                </Button>
              }
            />
          ))
        )}
      </SettingCard>

      <div className="mt-8">
        <SectionLabel>Bot memory</SectionLabel>
      </div>
      <SettingCard>
        {bots.length === 0 ? (
          <div className="px-4 py-3.5 text-sm text-muted-foreground">
            Create a bot in the sidebar to give it a memory file.
          </div>
        ) : (
          bots.map((bot) => (
            <SettingRow
              key={bot.id}
              title={bot.name}
              description="What this bot keeps between conversations"
              control={
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 px-2.5 text-xs"
                  onClick={() => {
                    setEditingAgent(null);
                    setEditingBot(bot);
                  }}
                >
                  Edit
                </Button>
              }
            />
          ))
        )}
      </SettingCard>

      <Dialog
        open={editorOpen}
        onOpenChange={(open) => {
          if (!open) {
            setEditingAgent(null);
            setEditingBot(null);
          }
        }}
      >
        <DialogContent size="xl">
          <DialogHeader>
            <DialogTitle>{editorTitle}</DialogTitle>
            <DialogDescription className="select-text break-all font-mono text-meta">
              {editorDesc}
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            {text === null ? (
              <p className="py-6 text-xs text-muted-foreground">Reading…</p>
            ) : (
              <textarea
                autoFocus
                value={text}
                spellCheck={false}
                onChange={(e) => setText(e.target.value)}
                aria-label={editorTitle}
                className="min-h-[50vh] w-full resize-y rounded-md border border-input bg-transparent px-3 py-2 font-mono text-xs leading-relaxed focus-ring"
              />
            )}
          </DialogBody>
          <DialogFooter>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setEditingAgent(null);
                setEditingBot(null);
              }}
            >
              Cancel
            </Button>
            <Button size="sm" disabled={text === null || saving} onClick={() => void save()}>
              {saving ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
