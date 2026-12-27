import { useEffect, useMemo, useState } from "react";
import { CreateAutomation, UpdateAutomation } from "../../../wailsjs/go/main/App";
import { ProviderPicker } from "@/components/agent/ProviderPicker";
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
import { AgentChoiceFields, type AgentChoices } from "@/features/agent-choices";
import { AutomationScheduleFields } from "./AutomationScheduleFields";
import {
  draftFromSchedule,
  expiresAtFor,
  scheduleFromDraft,
  type ExpiryChoice,
  type ScheduleDraft,
} from "./schedule";
import type { Automation, AutomationInput } from "./types";
import { useSchedulePreview } from "./useSchedulePreview";

type Props = {
  open: boolean;
  projectId: string;
  editing: Automation | null;
  sessionId?: string;
  onClose: () => void;
  onSaved: () => void;
};

export function AutomationEditorDialog({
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
  const [schedule, setSchedule] = useState<ScheduleDraft>(() => draftFromSchedule(null));
  const [sessionMode, setSessionMode] = useState("same");
  const [notify, setNotify] = useState("on-alert");
  const [expiry, setExpiry] = useState<ExpiryChoice>("never");
  const [adapterId, setAdapterId] = useState("");
  const [choices, setChoices] = useState<AgentChoices>({ model: "", effort: "", permissionMode: "" });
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
    setSchedule(draftFromSchedule(editing?.schedule));
    setChoices({
      model: editing?.chat?.model ?? "",
      effort: editing?.chat?.effort ?? "",
      // Nobody is there to answer a run, so one with a session of its own starts on Full access.
      permissionMode: editing ? editing.chat?.permissionMode ?? "" : sessionId ? "" : "full-access",
    });
  }, [open, editing, sessionId]);

  const finalSchedule = useMemo(() => scheduleFromDraft(schedule), [schedule]);
  const preview = useSchedulePreview(finalSchedule, open);

  const scheduleInvalid = preview !== null && !preview.ok;

  const save = async () => {
    if (busy || !name.trim() || !prompt.trim() || scheduleInvalid) return;
    setBusy(true);
    setError(null);
    try {
      const expiresAt = expiresAtFor(expiry, editing?.expiresAt ?? null);
      const chat = {
        model: choices.model,
        effort: choices.effort,
        permissionMode: choices.permissionMode ?? "",
      };
      if (editing) {
        await UpdateAutomation(editing.id, {
          name: name.trim(),
          prompt,
          schedule: finalSchedule,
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
        const input: AutomationInput = {
          projectId,
          name: name.trim(),
          prompt,
          schedule: finalSchedule,
          sessionMode,
          sessionId: sessionMode === "same" && boundSessionId ? boundSessionId : undefined,
          notify,
          adapterId: adapterId || undefined,
          chat,
          expiresAt,
        };
        await CreateAutomation(input);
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
                ? "Edit automation"
                : "New automation"}
          </DialogTitle>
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
                className="min-h-[120px]"
                placeholder="What should the agent do?"
              />
            </div>

            <div className="space-y-2.5">
              <span className="block text-[12px] font-medium text-muted-foreground">Schedule</span>
              <AutomationScheduleFields draft={schedule} onChange={setSchedule} preview={preview} />
            </div>

            <div className={cn("grid gap-3", boundBot ? "grid-cols-2" : "grid-cols-3")}>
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
            </div>
            {boundSession && !boundBot && sessionMode === "same" ? (
              <p className="text-[11.5px] text-muted-foreground">
                Scheduled prompts will be delivered to{" "}
                <span className="font-medium text-foreground">{boundSession.name}</span>.
              </p>
            ) : null}

            {!boundBot && adapters.length > 0 ? (
              <div className="space-y-1.5">
                <span className="text-[12px] font-medium text-muted-foreground">Agent</span>
                <ProviderPicker
                  className="h-9 w-full"
                  providers={adapters}
                  value={adapterId}
                  unsetLabel="Default agent"
                  defaultId={defaultAdapterId}
                  onChange={(id) => {
                    setAdapterId(id);
                    setChoices((c) => ({ ...c, model: "", effort: "" }));
                  }}
                />
              </div>
            ) : null}
            <AgentChoiceFields
              adapterId={boundBot?.adapterId || adapterId || boundSession?.adapterId || defaultAdapterId}
              value={choices}
              onChange={setChoices}
              withMode
              enabled={open}
            />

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
