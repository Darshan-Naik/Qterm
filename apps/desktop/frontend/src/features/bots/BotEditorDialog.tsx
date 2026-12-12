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
import { cn } from "@/lib/utils";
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

const FIELD =
  "w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-[12.5px] text-foreground outline-none focus-visible:ring-1 focus-visible:ring-ring";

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
      <DialogContent size="lg" className="max-h-[min(90vh,720px)] overflow-y-auto">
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
          <div className="mt-3 space-y-3">
            {!editing ? (
              <label className="flex items-start gap-3">
                <span className="w-16 shrink-0 pt-1.5 text-[11px] text-muted-foreground">Start</span>
                <select
                  className={cn(FIELD, "max-w-xs")}
                  value={templateId}
                  onChange={(e) => applyTemplate(e.target.value)}
                  aria-label="Start from"
                >
                  {BOT_TEMPLATES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}

            <div className="flex items-start gap-3">
              <span className="w-16 shrink-0 pt-2.5 text-[11px] text-muted-foreground">Face</span>
              <Suspense fallback={<div className="h-[76px]" />}>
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

            <label className="flex items-start gap-3">
              <span className="w-16 shrink-0 pt-1.5 text-[11px] text-muted-foreground">Name</span>
              <input
                className={FIELD}
                value={name}
                autoFocus
                onChange={(e) => setName(e.target.value)}
                placeholder="Reviewer"
                aria-label="Name"
              />
            </label>

            <label className="flex items-start gap-3">
              <span className="w-16 shrink-0 pt-1.5 text-[11px] text-muted-foreground">Purpose</span>
              <input
                className={FIELD}
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                placeholder="One line: what this bot is for"
                aria-label="Purpose"
              />
            </label>

            <label className="flex items-start gap-3">
              <span className="w-16 shrink-0 pt-1.5 text-[11px] text-muted-foreground">Soul</span>
              <textarea
                className={cn(FIELD, "min-h-[140px] resize-y leading-relaxed")}
                value={soul}
                onChange={(e) => setSoul(e.target.value)}
                placeholder="Who it is and how it works."
                aria-label="Soul"
                rows={8}
              />
            </label>

            {adaptersLoaded && adapters.length === 0 ? (
              <p className="text-[12px] text-amber-600 dark:text-amber-400">
                No agent CLI installed yet. Install one in Settings to run this bot.
              </p>
            ) : adapters.length > 1 ? (
              <label className="flex items-start gap-3">
                <span className="w-16 shrink-0 pt-1.5 text-[11px] text-muted-foreground">Agent</span>
                <select
                  className={cn(FIELD, "max-w-xs")}
                  value={adapterId}
                  onChange={(e) => setAdapterId(e.target.value)}
                  aria-label="Agent"
                >
                  {adapters.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name || a.id}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}

            {editing ? (
              <label className="flex items-start gap-3">
                <span className="w-16 shrink-0 pt-1.5 text-[11px] text-muted-foreground">Memory</span>
                <textarea
                  className={cn(FIELD, "min-h-[88px] resize-y leading-relaxed disabled:opacity-60")}
                  value={memory}
                  disabled={loadedMemory === null}
                  onChange={(e) => setMemory(e.target.value)}
                  placeholder={loadedMemory === null ? "Loading memory…" : "Standing notes this bot keeps."}
                  aria-label="Memory"
                  rows={4}
                />
              </label>
            ) : null}

            <label className="flex items-center gap-3">
              <span className="w-16 shrink-0 text-[11px] text-muted-foreground">Bubble</span>
              <button
                type="button"
                role="switch"
                aria-checked={showBubble}
                aria-label="Show floating bubble"
                className={cn(
                  "relative h-5 w-9 rounded-full transition-colors",
                  showBubble ? "bg-primary" : "bg-muted",
                )}
                onClick={() => setShowBubble((v) => !v)}
              >
                <span
                  className={cn(
                    "absolute top-0.5 size-4 rounded-full bg-background shadow transition-transform",
                    showBubble ? "left-4" : "left-0.5",
                  )}
                />
              </button>
              <span className="text-[12px] text-muted-foreground">Floating face on the desktop</span>
            </label>

            {error ? <p className="text-[12px] text-destructive">{error}</p> : null}
          </div>

          <DialogFooter className="mt-4">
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
