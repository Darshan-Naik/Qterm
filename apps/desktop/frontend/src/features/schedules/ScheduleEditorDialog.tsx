import { useEffect, useMemo, useState } from "react";
import { CreateSchedule, UpdateSchedule } from "../../../wailsjs/go/main/App";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useInstalledAdapters } from "@/hooks/useInstalledAdapters";
import { errorMessage } from "@/lib/errorMessage";
import { cn } from "@/lib/utils";
import { useBots } from "@/queries";
import { isUnbound } from "@/lib/sessions";
import { useUI } from "@/store/ui";
import { PromptField } from "@/features/prompt";
import { AgentModelPicker, useModelPicker } from "@/features/agent-choices";
import { ChatModeChoice, type ChatChoices } from "@/features/chat";
import { TimingFields } from "./TimingFields";
import {
  draftFromTiming,
  expiresAtFor,
  sameTiming,
  timingFromDraft,
  type ExpiryChoice,
  type TimingDraft,
} from "./timing";
import { isOver } from "./scheduleRows";
import type { Schedule, ScheduleInput } from "./types";
import { useTimingPreview } from "./useTimingPreview";

/** Columns for the row of small fields, by how many there are. */
const GRID = ["", "grid-cols-1", "grid-cols-2", "grid-cols-3"];

type Props = {
  open: boolean;
  projectId: string;
  editing: Schedule | null;
  sessionId?: string;
  onClose: () => void;
  onSaved: () => void;
};

export function ScheduleEditorDialog({
  open,
  projectId,
  editing,
  sessionId,
  onClose,
  onSaved,
}: Props) {
  const sessions = useUI((s) => s.sessions);
  const boundSessionId = editing?.sessionId || sessionId || "";
  const boundSession = useMemo(
    () => (boundSessionId ? sessions.find((s) => s.id === boundSessionId) ?? null : null),
    [sessions, boundSessionId]
  );

  // A bot's schedule runs in its own chat, under its own agent.
  const { data: bots } = useBots();
  const boundBot = boundSession?.botId ? bots?.find((b) => b.id === boundSession.botId) : undefined;

  const [name, setName] = useState("");
  const [prompt, setPrompt] = useState("");
  const [timing, setTiming] = useState<TimingDraft>(() => draftFromTiming(null));
  const [sessionMode, setSessionMode] = useState("same");
  const [notify, setNotify] = useState("on-alert");
  const [expiry, setExpiry] = useState<ExpiryChoice>("never");
  const [adapterId, setAdapterId] = useState("");
  const [choices, setChoices] = useState<ChatChoices>({});
  const { adapters, defaultAdapterId } = useInstalledAdapters(open, "chat");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(editing?.name ?? "");
    setPrompt(editing?.prompt ?? "");
    setSessionMode(editing?.sessionMode ?? "same");
    setNotify(editing?.notify ?? "on-alert");
    setAdapterId(editing?.adapterId ?? "");
    setExpiry(editing ? (editing.expiresAt ? "keep" : "never") : "never");
    setError(null);
    setTiming(draftFromTiming(editing?.timing));
    setChoices({
      model: editing?.chat?.model ?? "",
      effort: editing?.chat?.effort ?? "",
      // Nobody is there to answer a run, so one with a session of its own starts on Full access.
      permissionMode: editing ? editing.chat?.permissionMode ?? "" : sessionId ? "" : "full-access",
    });
    // Read once per open: the list refreshing mid-edit must not reset the form.
  }, [open, editing?.id, sessionId]);

  const finalTiming = useMemo(() => timingFromDraft(timing), [timing]);
  // A one-off that is over can still be renamed, say, at the time it had.
  const kept = !!editing && isOver(editing) && sameTiming(timing, editing.timing);
  const checked = useTimingPreview(finalTiming, open);
  const preview = kept ? null : checked;
  const once = timing.preset === "once";

  // Whose models are on offer: the bot's or the session's own agent, else the one picked or the default.
  const agentId = boundBot?.adapterId || adapterId || boundSession?.adapterId || defaultAdapterId;
  const picked =
    boundBot || adapterId || choices.model || choices.effort
      ? { adapterId: agentId, model: choices.model || undefined, effort: choices.effort || undefined }
      : null;
  const modelPicker = useModelPicker();

  const timingInvalid = preview !== null && !preview.ok;

  const save = async () => {
    if (busy || !name.trim() || !prompt.trim() || timingInvalid) return;
    setBusy(true);
    setError(null);
    try {
      const expiresAt = expiresAtFor(expiry, editing?.expiresAt ?? null);
      const chat = {
        model: choices.model ?? "",
        effort: choices.effort ?? "",
        permissionMode: choices.permissionMode ?? "",
      };
      if (editing) {
        await UpdateSchedule(editing.id, {
          name: name.trim(),
          prompt,
          ...(kept ? {} : { timing: finalTiming }),
          sessionMode,
          // A fresh run's last session is the app's to put away.
          ...(sessionMode === "same" ? { sessionId: boundSessionId } : {}),
          notify,
          adapterId,
          chat,
          expiresAt,
          expiresAtSet: true,
        });
      } else {
        const input: ScheduleInput = {
          projectId,
          name: name.trim(),
          prompt,
          timing: finalTiming,
          sessionMode,
          sessionId: sessionMode === "same" && boundSessionId ? boundSessionId : undefined,
          notify,
          adapterId: adapterId || undefined,
          chat,
          expiresAt,
        };
        await CreateSchedule(input);
      }
      onSaved();
      onClose();
    } catch (e) {
      setError(errorMessage(e, "Could not save"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (!next ? onClose() : undefined)}>
      <DialogContent size="lg" className="max-h-[min(88vh,680px)] overflow-y-auto" showClose>
        <DialogHeader>
          <DialogTitle>
            {boundBot
              ? `${editing ? "Edit" : "New"} schedule for ${boundBot.name}`
              : editing
                ? "Edit schedule"
                : "New schedule"}
          </DialogTitle>
          <DialogDescription>
            Qterm sends this prompt to the agent at set times, or once.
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
            <div className="space-y-1.5">
              <span className="text-[12px] font-medium text-muted-foreground">Prompt</span>
              <PromptField
                ariaLabel="Prompt"
                value={prompt}
                onChange={setPrompt}
                onSubmit={() => void save()}
                projectId={isUnbound(projectId) ? undefined : projectId}
                folder={(sessionMode === "same" && boundSession?.cwd) || undefined}
                adapterId={(sessionMode === "same" && boundSession?.adapterId) || adapterId || defaultAdapterId}
                onPickModel={modelPicker.show}
                placeholder="What should the agent do?"
              />
            </div>

            <div className="space-y-2.5">
              <span className="block text-[12px] font-medium text-muted-foreground">Runs</span>
              <TimingFields draft={timing} onChange={setTiming} preview={preview} />
            </div>

            <div className={cn("grid gap-3", GRID[(boundBot ? 1 : 2) + (once ? 0 : 1)])}>
              {boundBot ? null : (
                <label className="block space-y-1.5">
                  <span className="text-[12px] font-medium text-muted-foreground">Session</span>
                  <NativeSelect
                    value={sessionMode}
                    onChange={(e) => setSessionMode(e.target.value)}
                  >
                    <option value="same">
                      {boundSession ? `Continue in “${boundSession.name}”` : "Same session"}
                    </option>
                    <option value="fresh">Fresh each run</option>
                  </NativeSelect>
                </label>
              )}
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
              {/* A one-off is over after its run. */}
              {once ? null : (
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
                    <option value="1d">After 1 day</option>
                    <option value="7d">In 7 days</option>
                    <option value="30d">In 30 days</option>
                    <option value="never">Never</option>
                  </NativeSelect>
                </label>
              )}
            </div>
            {boundSession && !boundBot && sessionMode === "same" ? (
              <p className="text-[11.5px] text-muted-foreground">
                Scheduled prompts will be delivered to{" "}
                <span className="font-medium text-foreground">{boundSession.name}</span>.
              </p>
            ) : null}

            {adapters.length > 0 ? (
              <div className="space-y-1.5">
                <span className="text-[12px] font-medium text-muted-foreground">Agent</span>
                <div className="flex items-center gap-1.5">
                  <AgentModelPicker
                    control={modelPicker.control}
                    look="field"
                    align="start"
                    // A bot's schedule runs under the bot's own agent.
                    agents={boundBot ? adapters.filter((a) => a.id === boundBot.adapterId) : adapters}
                    value={picked}
                    withDefault
                    onClear={
                      boundBot
                        ? undefined
                        : () => {
                            setAdapterId("");
                            setChoices(({ permissionMode }) => ({ permissionMode }));
                          }
                    }
                    onChange={(next) => {
                      if (!boundBot) setAdapterId(next.adapterId);
                      setChoices(({ permissionMode }) => ({ permissionMode, model: next.model, effort: next.effort }));
                    }}
                  />
                  <ChatModeChoice
                    agent={adapters.find((a) => a.id === agentId)}
                    value={choices}
                    onChange={setChoices}
                    unsetLabel="Session default"
                  />
                </div>
              </div>
            ) : null}

            {error ? <p className="text-[12.5px] text-destructive">{error}</p> : null}
          </div>

          <DialogFooter className="mt-5">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={busy || !name.trim() || !prompt.trim() || timingInvalid}
            >
              {busy ? "Saving…" : editing ? "Save" : "Create"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
