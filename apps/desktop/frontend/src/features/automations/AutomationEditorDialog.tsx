import { useEffect, useMemo, useState } from "react";
import {
  CreateAutomation,
  ListAgentCLIs,
  PreviewAutomationSchedule,
  UpdateAutomation,
} from "../../../wailsjs/go/main/App";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { installedAdapters, type AgentCLIOption } from "@/features/teams/adapterLabels";
import type { Automation, AutomationInput, AutomationSchedule } from "./types";

type Props = {
  open: boolean;
  projectId: string;
  editing: Automation | null;
  onClose: () => void;
  onSaved: () => void;
};

type Preset = "interval" | "daily" | "weekdays" | "cron";

function scheduleFromPreset(
  preset: Preset,
  everyMinutes: number,
  hour: number,
  minute: number,
  cronExpr: string
): AutomationSchedule {
  if (preset === "interval") return { kind: "interval", everyMinutes: Math.max(1, everyMinutes) };
  if (preset === "daily") return { kind: "cron", expr: `${minute} ${hour} * * *` };
  if (preset === "weekdays") return { kind: "cron", expr: `${minute} ${hour} * * 1-5` };
  return { kind: "cron", expr: cronExpr.trim() };
}

export function AutomationEditorDialog({ open, projectId, editing, onClose, onSaved }: Props) {
  const [name, setName] = useState("");
  const [prompt, setPrompt] = useState("");
  const [preset, setPreset] = useState<Preset>("interval");
  const [everyMinutes, setEveryMinutes] = useState(30);
  const [hour, setHour] = useState(9);
  const [minute, setMinute] = useState(0);
  const [cronExpr, setCronExpr] = useState("0 9 * * 1-5");
  const [sessionMode, setSessionMode] = useState("same");
  const [notify, setNotify] = useState("on-alert");
  const [adapterId, setAdapterId] = useState("");
  const [adapters, setAdapters] = useState<AgentCLIOption[]>([]);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    void ListAgentCLIs().then((list) => setAdapters(installedAdapters((list as AgentCLIOption[]) || [])));
    setName(editing?.name ?? "");
    setPrompt(editing?.prompt ?? "");
    setSessionMode(editing?.sessionMode ?? "same");
    setNotify(editing?.notify ?? "on-alert");
    setAdapterId(editing?.adapterId ?? "");
    setError(null);
    if (editing?.schedule?.kind === "interval") {
      setPreset("interval");
      setEveryMinutes(editing.schedule.everyMinutes || 30);
    } else if (editing?.schedule?.kind === "cron") {
      setPreset("cron");
      setCronExpr(editing.schedule.expr || "0 9 * * 1-5");
    } else {
      setPreset("interval");
      setEveryMinutes(30);
    }
  }, [open, editing]);

  const schedule = useMemo(
    () => scheduleFromPreset(preset, everyMinutes, hour, minute, cronExpr),
    [preset, everyMinutes, hour, minute, cronExpr]
  );

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void PreviewAutomationSchedule(schedule).then((result) => {
        if (cancelled) return;
        const r = result as { ok: boolean; nextRunAt?: number; error?: string };
        if (!r.ok) {
          setPreview(r.error || "Invalid schedule");
          return;
        }
        setPreview(r.nextRunAt ? `Next run ${new Date(r.nextRunAt).toLocaleString()}` : null);
      });
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, schedule]);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      if (editing) {
        await UpdateAutomation(editing.id, {
          name,
          prompt,
          schedule,
          sessionMode,
          notify,
          adapterId,
          expiresAt: editing.expiresAt ?? null,
        });
      } else {
        const expiresAt = Date.now() + 7 * 24 * 60 * 60 * 1000;
        const input: AutomationInput = {
          projectId,
          name,
          prompt,
          schedule,
          sessionMode,
          notify,
          adapterId: adapterId || undefined,
          expiresAt,
        };
        await CreateAutomation(input);
      }
      onSaved();
      onClose();
    } catch (e) {
      setError(String((e as { message?: string })?.message || e || "Could not save"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (!next ? onClose() : undefined)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{editing ? "Edit automation" : "New automation"}</DialogTitle>
          <DialogDescription>
            A prompt Qterm delivers on a schedule. It survives session restarts.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-1">
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-muted-foreground">Name</span>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Morning status" />
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-muted-foreground">Prompt</span>
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              rows={5}
              spellCheck={false}
              className="w-full resize-y rounded-md border border-input bg-transparent px-3 py-2 text-[12.5px] leading-relaxed focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              placeholder="What should the agent do?"
            />
          </label>

          <div className="space-y-2">
            <span className="text-[11px] font-medium text-muted-foreground">Schedule</span>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ["interval", "Every…"],
                  ["daily", "Daily"],
                  ["weekdays", "Weekdays"],
                  ["cron", "Cron"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={`rounded-md border px-2.5 py-1 text-[11px] ${
                    preset === id
                      ? "border-foreground/30 bg-accent"
                      : "border-border/60 text-muted-foreground hover:bg-accent/50"
                  }`}
                  onClick={() => setPreset(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            {preset === "interval" ? (
              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  min={1}
                  value={everyMinutes}
                  onChange={(e) => setEveryMinutes(Number(e.target.value) || 1)}
                  className="h-8 w-24"
                />
                <span className="text-[12px] text-muted-foreground">minutes</span>
              </div>
            ) : null}
            {preset === "daily" || preset === "weekdays" ? (
              <div className="flex items-center gap-2 text-[12px]">
                <Input
                  type="number"
                  min={0}
                  max={23}
                  value={hour}
                  onChange={(e) => setHour(Math.min(23, Math.max(0, Number(e.target.value) || 0)))}
                  className="h-8 w-16"
                />
                <span>:</span>
                <Input
                  type="number"
                  min={0}
                  max={59}
                  value={minute}
                  onChange={(e) => setMinute(Math.min(59, Math.max(0, Number(e.target.value) || 0)))}
                  className="h-8 w-16"
                />
              </div>
            ) : null}
            {preset === "cron" ? (
              <Input
                value={cronExpr}
                onChange={(e) => setCronExpr(e.target.value)}
                className="font-mono text-[12px]"
                placeholder="0 9 * * 1-5"
              />
            ) : null}
            {preview ? (
              <p className="text-[11px] text-muted-foreground">{preview}</p>
            ) : null}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-muted-foreground">Session</span>
              <select
                value={sessionMode}
                onChange={(e) => setSessionMode(e.target.value)}
                className="h-8 w-full rounded-md border border-input bg-background px-2 text-[12px]"
              >
                <option value="same">Same session</option>
                <option value="fresh">Fresh each run</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-muted-foreground">Notify</span>
              <select
                value={notify}
                onChange={(e) => setNotify(e.target.value)}
                className="h-8 w-full rounded-md border border-input bg-background px-2 text-[12px]"
              >
                <option value="on-alert">On alert</option>
                <option value="always">Always</option>
                <option value="never">Never</option>
              </select>
            </label>
          </div>

          {adapters.length > 0 ? (
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-muted-foreground">Agent</span>
              <select
                value={adapterId}
                onChange={(e) => setAdapterId(e.target.value)}
                className="h-8 w-full rounded-md border border-input bg-background px-2 text-[12px]"
              >
                <option value="">Preferred default</option>
                {adapters.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name || a.id}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          {error ? <p className="text-[12px] text-destructive">{error}</p> : null}
        </div>

        <DialogFooter>
          <Button variant="ghost" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button size="sm" disabled={busy || !name.trim() || !prompt.trim()} onClick={() => void save()}>
            {busy ? "Saving…" : editing ? "Save" : "Create"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
