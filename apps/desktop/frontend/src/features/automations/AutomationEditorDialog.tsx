import { useEffect, useMemo, useState } from "react";
import {
  CreateAutomation,
  ListAgentCLIs,
  PreviewAutomationSchedule,
  UpdateAutomation,
} from "../../../wailsjs/go/main/App";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { installedAdapters, type AgentCLIOption } from "@/features/teams/adapterLabels";
import { formatRunTimestamp } from "./format";
import type { Automation, AutomationInput, AutomationSchedule } from "./types";

type Props = {
  open: boolean;
  projectId: string;
  editing: Automation | null;
  onClose: () => void;
  onSaved: () => void;
};

type Preset = "interval" | "daily" | "weekdays" | "cron";
type ExpiryChoice = "keep" | "never" | "7d" | "30d";

function parseCronPreset(expr: string): { preset: Preset; hour: number; minute: number } | null {
  const mDaily = /^(\d{1,2})\s+(\d{1,2})\s+\*\s+\*\s+\*$/.exec(expr.trim());
  if (mDaily) {
    const minute = Number(mDaily[1]);
    const hour = Number(mDaily[2]);
    if (minute >= 0 && minute <= 59 && hour >= 0 && hour <= 23) {
      return { preset: "daily", hour, minute };
    }
  }
  const mWeekdays = /^(\d{1,2})\s+(\d{1,2})\s+\*\s+\*\s+1-5$/.exec(expr.trim());
  if (mWeekdays) {
    const minute = Number(mWeekdays[1]);
    const hour = Number(mWeekdays[2]);
    if (minute >= 0 && minute <= 59 && hour >= 0 && hour <= 23) {
      return { preset: "weekdays", hour, minute };
    }
  }
  return null;
}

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

function clampInt(raw: string, min: number, max: number, fallback: number): number {
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function AutomationEditorDialog({ open, projectId, editing, onClose, onSaved }: Props) {
  const [name, setName] = useState("");
  const [prompt, setPrompt] = useState("");
  const [preset, setPreset] = useState<Preset>("interval");
  const [everyMinutes, setEveryMinutes] = useState(30);
  const [everyDraft, setEveryDraft] = useState("30");
  const [hour, setHour] = useState(9);
  const [hourDraft, setHourDraft] = useState("9");
  const [minute, setMinute] = useState(0);
  const [minuteDraft, setMinuteDraft] = useState("0");
  const [cronExpr, setCronExpr] = useState("0 9 * * 1-5");
  const [sessionMode, setSessionMode] = useState("same");
  const [notify, setNotify] = useState("on-alert");
  const [expiry, setExpiry] = useState<ExpiryChoice>("never");
  const [adapterId, setAdapterId] = useState("");
  const [adapters, setAdapters] = useState<AgentCLIOption[]>([]);
  const [preview, setPreview] = useState<{ ok: boolean; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    void ListAgentCLIs()
      .then((list) => setAdapters(installedAdapters((list as AgentCLIOption[]) || [])))
      .catch(() => {});
    setName(editing?.name ?? "");
    setPrompt(editing?.prompt ?? "");
    setSessionMode(editing?.sessionMode ?? "same");
    setNotify(editing?.notify ?? "on-alert");
    setAdapterId(editing?.adapterId ?? "");
    setExpiry(editing ? (editing.expiresAt ? "keep" : "never") : "never");
    setError(null);
    if (editing?.schedule?.kind === "interval") {
      const mins = Math.max(1, editing.schedule.everyMinutes || 30);
      setPreset("interval");
      setEveryMinutes(mins);
      setEveryDraft(String(mins));
    } else if (editing?.schedule?.kind === "cron") {
      const expr = editing.schedule.expr || "0 9 * * 1-5";
      const parsed = parseCronPreset(expr);
      if (parsed) {
        setPreset(parsed.preset);
        setHour(parsed.hour);
        setHourDraft(String(parsed.hour));
        setMinute(parsed.minute);
        setMinuteDraft(String(parsed.minute));
      } else {
        setPreset("cron");
      }
      setCronExpr(expr);
    } else {
      setPreset("interval");
      setEveryMinutes(30);
      setEveryDraft("30");
      setHour(9);
      setHourDraft("9");
      setMinute(0);
      setMinuteDraft("0");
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
      void PreviewAutomationSchedule(schedule)
        .then((result) => {
          if (cancelled) return;
          const r = result as { ok: boolean; nextRunAt?: number; error?: string };
          if (!r.ok) {
            setPreview({ ok: false, text: r.error || "Invalid schedule" });
            return;
          }
          setPreview(
            r.nextRunAt
              ? { ok: true, text: `Next run ${formatRunTimestamp(r.nextRunAt)}` }
              : null
          );
        })
        .catch(() => {
          if (!cancelled) setPreview({ ok: false, text: "Could not validate schedule" });
        });
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, schedule]);

  const commitEvery = () => {
    const v = clampInt(everyDraft, 1, 10080, everyMinutes);
    setEveryMinutes(v);
    setEveryDraft(String(v));
  };

  const commitHour = () => {
    const v = clampInt(hourDraft, 0, 23, hour);
    setHour(v);
    setHourDraft(String(v));
  };

  const commitMinute = () => {
    const v = clampInt(minuteDraft, 0, 59, minute);
    setMinute(v);
    setMinuteDraft(String(v));
  };

  const resolveExpiresAt = (): number | null => {
    if (expiry === "keep") return editing?.expiresAt ?? null;
    if (expiry === "7d") return Date.now() + 7 * 24 * 60 * 60 * 1000;
    if (expiry === "30d") return Date.now() + 30 * 24 * 60 * 60 * 1000;
    return null;
  };

  const scheduleInvalid = preview !== null && !preview.ok;

  const save = async () => {
    if (busy || !name.trim() || !prompt.trim() || scheduleInvalid) return;
    setBusy(true);
    setError(null);
    const finalSchedule = scheduleFromPreset(
      preset,
      clampInt(everyDraft, 1, 10080, everyMinutes),
      clampInt(hourDraft, 0, 23, hour),
      clampInt(minuteDraft, 0, 59, minute),
      cronExpr
    );
    try {
      const expiresAt = resolveExpiresAt();
      if (editing) {
        await UpdateAutomation(editing.id, {
          name: name.trim(),
          prompt,
          schedule: finalSchedule,
          sessionMode,
          notify,
          adapterId,
          expiresAt,
          expiresAtSet: true,
        });
      } else {
        const input: AutomationInput = {
          projectId,
          name: name.trim(),
          prompt,
          schedule: finalSchedule,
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
      <DialogContent size="lg" className="max-h-[min(88vh,680px)] overflow-y-auto" showClose>
        <DialogHeader>
          <DialogTitle>{editing ? "Edit automation" : "New automation"}</DialogTitle>
          <DialogDescription>
            A prompt Qterm delivers on a schedule. It survives session restarts.
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <div className="mt-5 space-y-4">
            <label className="block space-y-1.5">
              <span className="text-[12px] font-medium text-muted-foreground">Name</span>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Morning status"
                autoFocus
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-[12px] font-medium text-muted-foreground">Prompt</span>
              <Textarea
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                rows={5}
                spellCheck={false}
                className="min-h-[120px]"
                placeholder="What should the agent do?"
              />
            </label>

            <div className="space-y-2.5">
              <span className="block text-[12px] font-medium text-muted-foreground">Schedule</span>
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
                    className={`h-8 cursor-pointer rounded-lg border px-3 text-[12.5px] transition-colors ${
                      preset === id
                        ? "border-foreground/30 bg-accent text-foreground font-medium"
                        : "border-input/80 text-muted-foreground hover:bg-accent/50 hover:text-foreground"
                    }`}
                    onClick={() => setPreset(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {preset === "interval" ? (
                <div className="flex items-center gap-2.5">
                  <Input
                    inputMode="numeric"
                    value={everyDraft}
                    onChange={(e) => {
                      setEveryDraft(e.target.value);
                      const n = Number.parseInt(e.target.value, 10);
                      if (Number.isFinite(n) && n >= 1) setEveryMinutes(n);
                    }}
                    onBlur={commitEvery}
                    className="w-24"
                    aria-label="Interval minutes"
                  />
                  <span className="text-[13px] text-muted-foreground">minutes</span>
                </div>
              ) : null}
              {preset === "daily" || preset === "weekdays" ? (
                <div className="flex items-center gap-2 text-[13px]">
                  <Input
                    inputMode="numeric"
                    value={hourDraft}
                    onChange={(e) => {
                      setHourDraft(e.target.value);
                      const n = Number.parseInt(e.target.value, 10);
                      if (Number.isFinite(n) && n >= 0 && n <= 23) setHour(n);
                    }}
                    onBlur={commitHour}
                    className="w-20"
                    aria-label="Hour"
                  />
                  <span className="text-muted-foreground">:</span>
                  <Input
                    inputMode="numeric"
                    value={minuteDraft}
                    onChange={(e) => {
                      setMinuteDraft(e.target.value);
                      const n = Number.parseInt(e.target.value, 10);
                      if (Number.isFinite(n) && n >= 0 && n <= 59) setMinute(n);
                    }}
                    onBlur={commitMinute}
                    className="w-20"
                    aria-label="Minute"
                  />
                </div>
              ) : null}
              {preset === "cron" ? (
                <Input
                  value={cronExpr}
                  onChange={(e) => setCronExpr(e.target.value)}
                  className="font-mono text-[12.5px]"
                  placeholder="0 9 * * 1-5"
                  aria-label="Cron expression"
                />
              ) : null}
              {preview ? (
                <p
                  className={
                    preview.ok ? "text-[12px] text-muted-foreground" : "text-[12px] text-destructive"
                  }
                >
                  {preview.text}
                </p>
              ) : null}
            </div>

            <div className="grid grid-cols-3 gap-3">
              <label className="block space-y-1.5">
                <span className="text-[12px] font-medium text-muted-foreground">Session</span>
                <NativeSelect
                  value={sessionMode}
                  onChange={(e) => setSessionMode(e.target.value)}
                >
                  <option value="same">Same session</option>
                  <option value="fresh">Fresh each run</option>
                </NativeSelect>
              </label>
              <label className="block space-y-1.5">
                <span className="text-[12px] font-medium text-muted-foreground">Notify</span>
                <NativeSelect
                  value={notify}
                  onChange={(e) => setNotify(e.target.value)}
                >
                  <option value="on-alert">On alert</option>
                  <option value="always">Always</option>
                  <option value="never">Never</option>
                </NativeSelect>
              </label>
              <label className="block space-y-1.5">
                <span className="text-[12px] font-medium text-muted-foreground">Expires</span>
                <NativeSelect
                  value={expiry}
                  onChange={(e) => setExpiry(e.target.value as ExpiryChoice)}
                >
                  {editing?.expiresAt ? (
                    <option value="keep">
                      {new Date(editing.expiresAt).toLocaleDateString()}
                    </option>
                  ) : null}
                  <option value="never">Never</option>
                  <option value="7d">In 7 days</option>
                  <option value="30d">In 30 days</option>
                </NativeSelect>
              </label>
            </div>

            {adapters.length > 0 ? (
              <label className="block space-y-1.5">
                <span className="text-[12px] font-medium text-muted-foreground">Agent</span>
                <NativeSelect
                  value={adapterId}
                  onChange={(e) => setAdapterId(e.target.value)}
                >
                  <option value="">Preferred default</option>
                  {adapters.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name || a.id}
                    </option>
                  ))}
                </NativeSelect>
              </label>
            ) : null}

            {error ? <p className="text-[12.5px] text-destructive">{error}</p> : null}
          </div>

          <DialogFooter className="mt-5">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={busy || !name.trim() || !prompt.trim() || scheduleInvalid}
            >
              {busy ? "Saving…" : editing ? "Save" : "Create"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
