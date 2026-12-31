import { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  BotMemoryRead,
  BotMemoryWrite,
  CreateBot,
  ListBots,
  SaveBotSoul,
  UpdateBot,
} from "../../../wailsjs/go/main/App";
import { DocumentNotice } from "@/components/DocumentNotice";
import { ProviderPicker } from "@/components/agent/ProviderPicker";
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
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useInstalledAdapters } from "@/hooks/useInstalledAdapters";
import { errorMessage } from "@/lib/errorMessage";
import { focusSession } from "@/lib/sessions";
import { clearUnsavedText, setUnsavedText } from "@/lib/unsavedWork";
import { BOT_TEMPLATES } from "./botTemplates";
import { resolveBotFace } from "./resolveBotFace";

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

const ROW_LABEL = "w-20 shrink-0 pt-2 text-sm font-normal text-muted-foreground";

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
  const { adapters, defaultAdapterId, loaded: adaptersLoaded } = useInstalledAdapters(open, "crew");
  const [memory, setMemory] = useState("");
  const [loadedMemory, setLoadedMemory] = useState<{ text: string; version: string } | null>(null);
  const [loadedSoul, setLoadedSoul] = useState("");
  const [clash, setClash] = useState<{ field: "soul" | "memory"; text: string; version: string } | null>(null);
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
    setLoadedSoul(editing?.soul ?? "");
    setClash(null);
    setBusy(false);
    setError(null);

    if (!editing) return;
    let cancelled = false;
    void BotMemoryRead(editing.id)
      .then((read) => {
        if (cancelled) return;
        const loaded = { text: read?.text ?? "", version: read?.version ?? "" };
        setMemory(loaded.text);
        setLoadedMemory(loaded);
      })
      .catch(() => {
        if (cancelled) return;
        setMemory("");
        setLoadedMemory({ text: "", version: "" });
      });
    return () => {
      cancelled = true;
    };
  }, [open, editing]);

  useEffect(() => {
    if (open && !editing && !adapterId && defaultAdapterId) {
      setAdapterId(defaultAdapterId);
    }
  }, [open, editing, adapterId, defaultAdapterId]);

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

  const canSubmit = !!name.trim() && !busy && clash === null;

  const submit = async (): Promise<boolean> => {
    if (!canSubmit) return false;
    setBusy(true);
    setError(null);
    try {
      const face = await resolveBotFace(icon, name, faceColor);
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
        if (loadedMemory !== null && memory !== loadedMemory.text) {
          const result = await BotMemoryWrite(editing.id, memory, loadedMemory.version);
          if (!result.ok) {
            if (result.reason) {
              const latest = await BotMemoryRead(editing.id);
              setClash({ field: "memory", text: latest?.text ?? "", version: latest?.version ?? "" });
              return false;
            }
            setError(result.error || "Memory could not be written");
            return false;
          }
          setLoadedMemory({ text: memory, version: result.version ?? "" });
        }
        if (soul.trim() !== loadedSoul.trim()) {
          const result = await SaveBotSoul(editing.id, soul, loadedSoul);
          if (!result.ok) {
            if (result.reason) {
              const bots = await ListBots();
              const theirs = bots?.find((b) => b.id === editing.id)?.soul ?? "";
              setClash({ field: "soul", text: theirs, version: theirs });
              return false;
            }
            setError(result.error || "Soul could not be saved");
            return false;
          }
          setLoadedSoul(result.version ?? soul.trim());
        }
        await UpdateBot(editing.id, { ...input, keepSoul: true });
        onSaved();
      } else {
        const bot = await CreateBot(input);
        if (bot?.sessionId) focusSession(bot.sessionId);
        onSaved();
      }
      onClose();
      return true;
    } catch (e) {
      setError(errorMessage(e, "Could not save"));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const dirty =
    editing !== null &&
    (soul.trim() !== loadedSoul.trim() || (loadedMemory !== null && memory !== loadedMemory.text));
  const submitRef = useRef(submit);
  submitRef.current = submit;
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const editingId = editing?.id;
  const editingName = editing?.name;
  useEffect(() => {
    if (!dirty || !editingId) return;
    const key = `bot:${editingId}`;
    setUnsavedText({
      key,
      path: editingName || "Bot",
      apply: async (action) => {
        if (action === "auto") return false;
        if (action === "save") return submitRef.current();
        closeRef.current();
        return true;
      },
    });
    return () => clearUnsavedText(key);
  }, [dirty, editingId, editingName]);

  const clashNotice = (field: "soul" | "memory") =>
    clash?.field === field ? (
      <DocumentNotice
        boxed
        inApp
        disk={{ kind: "changed", text: clash.text, version: clash.version }}
        onKeepMine={() => {
          if (field === "soul") setLoadedSoul(clash.text);
          else setLoadedMemory({ text: clash.text, version: clash.version });
          setClash(null);
        }}
        onUseTheirs={() => {
          if (field === "soul") {
            setSoul(clash.text);
            setLoadedSoul(clash.text);
          } else {
            setMemory(clash.text);
            setLoadedMemory({ text: clash.text, version: clash.version });
          }
          setClash(null);
        }}
      />
    ) : null;

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>{editing ? `Edit ${editing.name}` : "New bot"}</DialogTitle>
          <DialogDescription>
            A standing agent with a role. It can open jobs and hand work to workers.
          </DialogDescription>
        </DialogHeader>

        <form className="contents"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >

          <DialogBody className="space-y-4">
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
              <span className="w-20 shrink-0 pt-2.5 text-sm font-normal text-muted-foreground">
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
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                {clashNotice("soul")}
                <Textarea
                  className="min-h-[168px]"
                  value={soul}
                  onChange={(e) => setSoul(e.target.value)}
                  placeholder="Who it is and how it works."
                  aria-label="Soul"
                  rows={8}
                />
              </div>
            </label>

            {adaptersLoaded && adapters.length === 0 ? (
              <p className="pl-24 text-sm text-status-waiting">
                No installed agent can run a bot. Install one in Settings.
              </p>
            ) : adapters.length > 0 ? (
              <div className="flex items-start gap-4">
                <span className={ROW_LABEL}>Agent</span>
                <ProviderPicker
                  className="h-9 w-full max-w-sm"
                  providers={adapters}
                  value={adapterId}
                  defaultId={defaultAdapterId}
                  onChange={setAdapterId}
                />
              </div>
            ) : null}

            {editing ? (
              <label className="flex items-start gap-4">
                <span className={ROW_LABEL}>Memory</span>
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  {clashNotice("memory")}
                  <Textarea
                    className="min-h-[96px]"
                    value={memory}
                    disabled={loadedMemory === null}
                    onChange={(e) => setMemory(e.target.value)}
                    placeholder={loadedMemory === null ? "Loading memory…" : "Standing notes this bot keeps."}
                    aria-label="Memory"
                    rows={4}
                  />
                </div>
              </label>
            ) : null}

            <label className="flex items-center gap-4 pt-0.5">
              <span className="w-20 shrink-0 text-sm font-normal text-muted-foreground">
                Bubble
              </span>
              <div className="flex items-center gap-3">
                <Switch
                  checked={showBubble}
                  onCheckedChange={setShowBubble}
                  aria-label="Show floating bubble"
                />
                <span className="text-sm text-muted-foreground">Floating face on the desktop</span>
              </div>
            </label>

            {error ? <p className="pl-24 text-sm text-destructive">{error}</p> : null}

          </DialogBody>

          <DialogFooter>
            <Button size="sm" type="button" variant="ghost" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button size="sm" type="submit" disabled={!canSubmit}>
              {editing ? "Save" : "Create"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
