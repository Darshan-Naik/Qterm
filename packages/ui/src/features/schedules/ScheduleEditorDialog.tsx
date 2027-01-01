import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { CreateSchedule, UpdateSchedule } from "../../../wailsjs/go/main/App";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormGrid } from "@/components/form/FormGrid";
import { FormRow } from "@/components/form/FormRow";
import { onSubmitKey } from "@/components/form/submitKey";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useInstalledAdapters } from "@/hooks/useInstalledAdapters";
import { errorMessage } from "@/lib/errorMessage";
import { projectAccent } from "@/lib/projectColors";
import { useBots } from "@/queries";
import { isUnbound } from "@/lib/sessions";
import { useUI } from "@/store/ui";
import { PromptField } from "@/features/prompt";
import { AgentModelPicker, useModelPicker } from "@/features/agent-choices";
import { ChatModeChoice, type ChatChoices } from "@/features/chat";
import { ExpirySelect } from "./ExpirySelect";
import { NotifySelect } from "./NotifySelect";
import { openScheduleDetail } from "./openScheduleDetail";
import { DEFAULT_EXPIRY } from "./options";
import { ScheduleAccessHint } from "./ScheduleAccessHint";
import { SessionModeField } from "./SessionModeField";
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
import { useScheduleExecution } from "./useScheduleExecution";
import { useTimingPreview } from "./useTimingPreview";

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
  const [expiry, setExpiry] = useState<ExpiryChoice>(DEFAULT_EXPIRY);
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
    setExpiry(editing ? (editing.expiresAt ? "keep" : "never") : DEFAULT_EXPIRY);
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

  const project = useUI((s) => s.projects.find((p) => p.id === projectId));
  const chat = useMemo(
    () => ({ model: choices.model ?? "", effort: choices.effort ?? "", permissionMode: choices.permissionMode ?? "" }),
    [choices]
  );
  const execution = useScheduleExecution({ adapterId, sessionMode, sessionId: boundSessionId, chat }, open);

  const ready = !busy && !!name.trim() && !!prompt.trim() && !(preview !== null && !preview.ok);

  const save = async () => {
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      const expiresAt = expiresAtFor(expiry, editing?.expiresAt ?? null);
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
        const created = await CreateSchedule(input as never);
        toast.success(`Scheduled “${input.name}”`);
        // It has no session until its first run: its tab is where it shows.
        if (created?.id) openScheduleDetail({ id: created.id, projectId, sessionMode, sessionId: input.sessionId });
      }
      onSaved();
      onClose();
    } catch (e) {
      setError(errorMessage(e, "Could not save"));
    } finally {
      setBusy(false);
    }
  };

  const place = boundBot
    ? { name: boundBot.name, color: boundBot.color }
    : project
      ? { name: project.name, color: projectAccent(project.color) }
      : { name: "Home", color: undefined };

  return (
    <Dialog open={open} onOpenChange={(next) => (!next ? onClose() : undefined)}>
      <DialogContent
        size="lg"
        className="max-w-[600px]"
        onKeyDown={onSubmitKey(() => void save())}
      >
        <DialogHeader>
          <DialogTitle>{editing ? "Edit schedule" : "New schedule"}</DialogTitle>
          <DialogDescription>Sends this prompt to the agent at set times, or once.</DialogDescription>
        </DialogHeader>

        <form
          className="contents"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <DialogBody>
            <FormGrid>
              <FormRow label="Name">
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Morning status"
                  aria-label="Name"
                  autoFocus
                />
              </FormRow>
              <FormRow label="Prompt">
                <PromptField
                  ariaLabel="Prompt"
                  value={prompt}
                  onChange={setPrompt}
                  onSubmit={() => void save()}
                  projectId={isUnbound(projectId) ? undefined : projectId}
                  folder={(sessionMode === "same" && boundSession?.cwd) || undefined}
                  adapterId={(sessionMode === "same" && boundSession?.adapterId) || adapterId || defaultAdapterId}
                  onPickModel={modelPicker.show}
                  rows={3}
                  placeholder="What to check, where, and what is worth reporting"
                />
              </FormRow>
              <FormRow label="Runs" compact>
                <TimingFields draft={timing} onChange={setTiming} preview={preview} />
              </FormRow>
              {/* It stays where it was made: in its bot, or its project. */}
              <FormRow label="In">
                <span className="flex h-8 items-center gap-2 text-sm text-foreground">
                  <span
                    aria-hidden
                    className="size-2.5 shrink-0 rounded-[3px] bg-muted-foreground/40"
                    style={place.color ? { backgroundColor: place.color } : undefined}
                  />
                  <span className="truncate">{place.name}</span>
                </span>
              </FormRow>
              {adapters.length > 0 ? (
                <FormRow label="Agent">
                  <div className="flex flex-col gap-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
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
                      {execution?.chat === false ? null : (
                        <ChatModeChoice
                          agent={adapters.find((a) => a.id === (execution?.adapterId || agentId))}
                          value={choices}
                          onChange={setChoices}
                          unsetLabel="Session default"
                        />
                      )}
                    </div>
                    <ScheduleAccessHint execution={execution} isNew={!editing} />
                  </div>
                </FormRow>
              ) : null}
              {boundBot ? null : (
                <FormRow label="Session" compact>
                  <SessionModeField value={sessionMode} onChange={setSessionMode} sessionName={boundSession?.name} />
                </FormRow>
              )}
              <FormRow label="Notify">
                <NotifySelect value={notify} onChange={setNotify} />
              </FormRow>
              {/* A one-off is over after its run. */}
              {once ? null : (
                <FormRow label="Stop">
                  <ExpirySelect value={expiry} onChange={setExpiry} current={editing?.expiresAt} />
                </FormRow>
              )}
              {error ? <p className="col-start-2 narrow:col-start-1 text-meta text-destructive">{error}</p> : null}
            </FormGrid>
          </DialogBody>

          <DialogFooter>
            <Button type="button" size="sm" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={!ready}>
              {busy ? "Saving…" : editing ? "Save" : "Create schedule"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
