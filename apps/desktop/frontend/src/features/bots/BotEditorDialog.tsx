import { lazy, Suspense, useEffect, useState } from "react";
import {
  BotMemoryRead,
  BotMemoryWrite,
  CreateBot,
  DefaultAdapterID,
  ListAgentCLIs,
  UpdateBot,
} from "../../../wailsjs/go/main/App";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { focusSession } from "@/lib/sessions";
import { installedAdapters, type AgentCLIOption } from "@/features/teams/adapterLabels";
import { BOT_TEMPLATES } from "./botTemplates";
import { parseExtensionFaceIcon } from "./botFaceIcon";

// Loads with the face renderer, when the dialog first opens.
const BotFacePicker = lazy(() => import("./BotFacePicker"));

export type BotEditorTarget =
  | { mode: "new" }
  | {
      mode: "edit";
      bot: {
        id: string;
        name: string;
        purpose?: string;
        soul?: string;
        adapterId?: string;
        sessionId: string;
        color?: string;
        icon?: string;
        showBubble?: boolean | null;
      };
    };

const ROW_LABEL = "w-20 shrink-0 pt-2 text-[12.5px] font-normal text-muted-foreground";

export function BotEditorDialog({
  target,
  onClose,
  onSaved,
}: {
  target: BotEditorTarget | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const open = target !== null;
  const editing = target?.mode === "edit" ? target.bot : null;

  const [name, setName] = useState("");
  const [purpose, setPurpose] = useState("");
  const [soul, setSoul] = useState("");
  const [adapterId, setAdapterId] = useState("");
  const [adapters, setAdapters] = useState<AgentCLIOption[]>([]);
  const [adaptersLoaded, setAdaptersLoaded] = useState(false);
  const [memory, setMemory] = useState("");
  const [loadedMemory, setLoadedMemory] = useState<string | null>(null);
  const [templateId, setTemplateId] = useState("blank");
  const [showBubble, setShowBubble] = useState(true);
  // Chosen face, or null for the one the name picks; colour of a picked extension face.
  const [icon, setIcon] = useState<string | null>(null);
  const [faceColor, setFaceColor] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(editing?.name ?? "");
    setPurpose(editing?.purpose ?? "");
    setSoul(editing?.soul ?? "");
    setAdapterId(editing?.adapterId ?? "");
    setShowBubble(editing ? !!editing.showBubble : true);
    setIcon(editing?.icon || null);
    setFaceColor(undefined);
    setTemplateId("blank");
    setMemory("");
    setLoadedMemory(null);
    setAdaptersLoaded(false);
    setBusy(false);
    setError(null);

    let cancelled = false;
    void ListAgentCLIs()
      .then((list) => {
        if (cancelled) return;
        const installed = installedAdapters((list as AgentCLIOption[]) || []);
        setAdapters(installed);
        setAdaptersLoaded(true);
        if (!editing) {
          void DefaultAdapterID()
            .then((id) => {
              if (!cancelled) setAdapterId(id || installed[0]?.id || "");
            })
            .catch(() => {
              if (!cancelled) setAdapterId(installed[0]?.id || "");
            });
        }
      })
      .catch(() => {
        if (!cancelled) setAdaptersLoaded(true);
      });
    if (editing) {
      void BotMemoryRead(editing.id)
        .then((text) => {
          if (cancelled) return;
          setMemory(text ?? "");
          setLoadedMemory(text ?? "");
        })
        .catch(() => {
          if (cancelled) return;
          setMemory("");
          setLoadedMemory("");
        });
    }
    return () => {
      cancelled = true;
    };
  }, [open, editing]);

  const applyTemplate = (id: string) => {
    setTemplateId(id);
    if (id === "blank") {
      setName("");
      setPurpose("");
      setSoul("");
      setIcon(null);
      return;
    }
    const t = BOT_TEMPLATES.find((x) => x.id === id);
    if (!t) return;
    setName(t.name);
    setPurpose(t.purpose);
    setSoul(t.soul);
    setIcon(t.icon ?? null);
  };

  // A bot wears its character's colour; an extension face its own, if it has one.
  const resolveFace = async (): Promise<{ icon: string; color?: string }> => {
    if (icon && parseExtensionFaceIcon(icon)) return { icon, color: faceColor };
    const { mascotFor, mascotColor } = await import("./mascots");
    const type = mascotFor({ icon, name: name.trim() });
    return { icon: type, color: mascotColor(type) };
  };

  const submit = async () => {
    if (!name.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const face = await resolveFace();
      const input = {
        icon: face.icon,
        color: face.color,
        name: name.trim(),
        purpose: purpose.trim(),
        soul: soul.trim(),
        adapterId: adapterId.trim(),
        showBubble,
      };
      if (editing) {
        await UpdateBot(editing.id, input);
        onSaved();
        if (loadedMemory !== null && memory !== loadedMemory) {
          const result = (await BotMemoryWrite(editing.id, memory)) as {
            ok: boolean;
            error?: string;
          };
          if (!result.ok) {
            setError(result.error || "Bot saved, but memory could not be written");
            return;
          }
        }
      } else {
        const bot = await CreateBot(input);
        if (bot?.sessionId) focusSession(bot.sessionId);
        onSaved();
      }
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent size="lg" className="max-h-[min(90vh,760px)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editing ? `Edit ${editing.name}` : "New bot"}</DialogTitle>
          <DialogDescription>
            A standing agent with a role. It can open jobs and hand work to workers.
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <div className="mt-5 space-y-4">
            {!editing ? (
              <label className="flex items-start gap-4">
                <span className={ROW_LABEL}>Start</span>
                <NativeSelect
                  wrapperClassName="max-w-sm"
                  value={templateId}
                  onChange={(e) => applyTemplate(e.target.value)}
                  aria-label="Start from"
                >
                  {BOT_TEMPLATES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </NativeSelect>
              </label>
            ) : null}

            <div className="flex items-start gap-4">
              <span className="w-20 shrink-0 pt-2.5 text-[12.5px] font-normal text-muted-foreground">
                Face
              </span>
              <div className="min-w-0 flex-1">
                <Suspense fallback={<div className="h-[88px]" />}>
                  <BotFacePicker
                    name={name}
                    value={icon}
                    onChange={(next, color) => {
                      setIcon(next);
                      setFaceColor(color);
                    }}
                  />
                </Suspense>
              </div>
            </div>

            <label className="flex items-start gap-4">
              <span className={ROW_LABEL}>Name</span>
              <Input
                value={name}
                autoFocus
                onChange={(e) => setName(e.target.value)}
                placeholder="Reviewer"
                aria-label="Name"
              />
            </label>

            <label className="flex items-start gap-4">
              <span className={ROW_LABEL}>Purpose</span>
              <Input
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                placeholder="One line: what this bot is for"
                aria-label="Purpose"
              />
            </label>

            <label className="flex items-start gap-4">
              <span className={ROW_LABEL}>Soul</span>
              <Textarea
                className="min-h-[168px]"
                value={soul}
                onChange={(e) => setSoul(e.target.value)}
                placeholder="Who it is and how it works."
                aria-label="Soul"
                rows={8}
              />
            </label>

            {adaptersLoaded && adapters.length === 0 ? (
              <p className="pl-24 text-[12.5px] text-amber-600 dark:text-amber-400">
                No agent CLI installed yet. Install one in Settings to run this bot.
              </p>
            ) : adapters.length > 0 ? (
              <label className="flex items-start gap-4">
                <span className={ROW_LABEL}>Agent</span>
                <NativeSelect
                  wrapperClassName="max-w-sm"
                  value={adapterId}
                  onChange={(e) => setAdapterId(e.target.value)}
                  aria-label="Agent"
                >
                  {adapters.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name || a.id}
                    </option>
                  ))}
                </NativeSelect>
              </label>
            ) : null}

            {editing ? (
              <label className="flex items-start gap-4">
                <span className={ROW_LABEL}>Memory</span>
                <Textarea
                  className="min-h-[96px]"
                  value={memory}
                  disabled={loadedMemory === null}
                  onChange={(e) => setMemory(e.target.value)}
                  placeholder={loadedMemory === null ? "Loading memory…" : "Standing notes this bot keeps."}
                  aria-label="Memory"
                  rows={4}
                />
              </label>
            ) : null}

            <label className="flex items-center gap-4 pt-0.5">
              <span className="w-20 shrink-0 text-[12.5px] font-normal text-muted-foreground">
                Bubble
              </span>
              <div className="flex items-center gap-3">
                <Switch
                  checked={showBubble}
                  onCheckedChange={setShowBubble}
                  aria-label="Show floating bubble"
                />
                <span className="text-[13px] text-muted-foreground">Floating face on the desktop</span>
              </div>
            </label>

            {error ? <p className="pl-24 text-[12.5px] text-destructive">{error}</p> : null}
          </div>

          <DialogFooter className="mt-6">
            <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={!name.trim() || busy}>
              {editing ? "Save" : "Create"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
