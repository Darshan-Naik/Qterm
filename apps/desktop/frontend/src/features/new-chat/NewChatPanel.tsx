import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
} from "react";
import { motion } from "motion/react";
import { ArrowUp, Download, GitBranch, Loader2, Mic, Plus } from "lucide-react";
import { toast } from "sonner";
import { DefaultAdapterID } from "../../../wailsjs/go/main/App";
import { WithTooltip } from "@/components/ui/tooltip";
import { ChatModeChoice, ChatModelChoice, type ChatChoices } from "@/features/chat";
import { ComposerAttachments } from "@/features/chat/composer/ComposerAttachments";
import { useComposerAttachments } from "@/features/chat/composer/useComposerAttachments";
import { DictationView, toggleDictation, useDictation, useInlineDictation } from "@/features/dictation";
import { scheduleFromDraft, useSchedulePreview } from "@/features/automations";
import { BOT_TEMPLATES } from "@/features/bots";
import { hireableRoles, useOrchestratorsData } from "@/features/orchestrators";
import { useAgentAdapters, type AgentAdapter } from "@/hooks/useAgentAdapters";
import { readDeviceJSON, writeDeviceJSON } from "@/lib/deviceStore";
import { errorMessage } from "@/lib/errorMessage";
import { installAgentInTerminal } from "@/lib/installAgent";
import { MOTION_EASE } from "@/lib/motion";
import { filterActiveProviders } from "@/lib/providers";
import { isUnbound } from "@/lib/sessions";
import { cn } from "@/lib/utils";
import { useGitStatus } from "@/queries";
import { useUI } from "@/store/ui";
import { AutomationSetup } from "./AutomationSetup";
import { BotSetup } from "./BotSetup";
import { NewChatAgentPicker } from "./NewChatAgentPicker";
import { NewChatGreeting } from "./NewChatGreeting";
import { NEW_CHAT_KIND_LOOKS, NewChatKindTabs } from "./NewChatKindTabs";
import { NewChatProjectPicker } from "./NewChatProjectPicker";
import { clearNewChatDraft, readNewChatDraft, writeNewChatDraft, type NewChatDraft } from "./newChatDraft";
import { choiceKey, sanitizeNewChatMemory, titleFromText, type NewChatKind, type NewChatMemory } from "./newChatMemory";
import { createAutomation, createBot, startSession, startOrchestrator } from "./sendNewChat";
import { OrchestratorSetup } from "./OrchestratorSetup";

const MEMORY_KEY = "qterm.newChat";
/** Stored when Home is picked, so it isn't read as "follow the sidebar". */
const HOME_PICK = "home";

/** About ten lines, as in the chat's own box; past that it scrolls. */
const MAX_TEXTAREA_HEIGHT = 224;

const ICON_BUTTON_CLASS =
  "flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground disabled:opacity-40";

/** The pick for this kind, else the default agent if installed, else any installed one. */
function resolveAgent(
  options: AgentAdapter[],
  picked: string | undefined,
  defaultId: string
): AgentAdapter | undefined {
  return (
    options.find((a) => a.id === picked) ??
    options.find((a) => a.id === defaultId && a.installed) ??
    options.find((a) => a.installed) ??
    options[0]
  );
}

/**
 * The New tab: a prompt box that starts a session, orchestrator, automation or bot
 * in a picked project and agent. Nothing is made until it is sent; then what
 * it made takes this tab's place.
 */
export function NewChatPanel({ paneId }: { paneId: string }) {
  const projects = useUI((s) => s.projects);
  const activeScope = useUI((s) => s.activeScope);
  const [memory, setMemory] = useState<NewChatMemory>(() =>
    sanitizeNewChatMemory(readDeviceJSON<unknown>(MEMORY_KEY, null))
  );
  const remember = useCallback((patch: Partial<NewChatMemory>) => {
    setMemory((current) => {
      const next = { ...current, ...patch };
      writeDeviceJSON(MEMORY_KEY, next);
      return next;
    });
  }, []);

  const [draft, setDraftState] = useState<NewChatDraft>(readNewChatDraft);
  const setDraft = useCallback((patch: Partial<NewChatDraft>) => {
    setDraftState((current) => {
      const next = { ...current, ...patch };
      writeNewChatDraft(next);
      return next;
    });
  }, []);
  const [sending, setSending] = useState(false);
  const [installing, setInstalling] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const kind = memory.kind;
  const look = NEW_CHAT_KIND_LOOKS[kind];

  // ── Where ─────────────────────────────────────────────────────────────
  // The picked project while it still exists (Home included), else the sidebar's.
  const projectId = useMemo(() => {
    const picked = memory.projectId;
    if (picked === HOME_PICK) return "";
    if (picked && projects.some((p) => p.id === picked)) return picked;
    return !isUnbound(activeScope) && projects.some((p) => p.id === activeScope) ? activeScope : "";
  }, [memory.projectId, projects, activeScope]);
  const project = projects.find((p) => p.id === projectId);
  const { data: gitData } = useGitStatus(project?.path);
  const branch = (gitData as { isRepo?: boolean; branch?: string } | undefined)?.branch || "";

  // ── Who ───────────────────────────────────────────────────────────────
  const agents = useAgentAdapters();
  const [defaultAdapterId, setDefaultAdapterId] = useState("");
  useEffect(() => {
    let cancelled = false;
    void DefaultAdapterID()
      .then((id) => !cancelled && setDefaultAdapterId(id || ""))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  // A session opens as a chat, so only agents that have one; of those, the
  // installed ones (or the core agents to install, when none is).
  const options = useMemo(
    () => filterActiveProviders(kind === "session" ? agents.filter((a) => a.chat) : agents),
    [agents, kind]
  );
  const agent = resolveAgent(options, memory.agents[kind], defaultAdapterId);
  const missing = agent && !agent.installed ? agent : undefined;

  // Mode, model and effort, per kind and agent. Unset runs on the agent's defaults.
  const key = choiceKey(kind, agent?.id ?? "");
  const choices: ChatChoices = memory.choices[key] ?? {};
  const setChoices = (next: ChatChoices) => remember({ choices: { ...memory.choices, [key]: next } });
  const showModel = Boolean(agent?.chat);
  // An orchestrator's members and a bot each run their own mode.
  const showMode = showModel && (kind === "session" || kind === "automation");

  // ── Each kind's settings ──────────────────────────────────────────────
  const { roles } = useOrchestratorsData();
  const hireable = useMemo(() => hireableRoles(roles), [roles]);
  const schedule = useMemo(() => scheduleFromDraft(draft.automation.schedule), [draft.automation.schedule]);
  const preview = useSchedulePreview(schedule, kind === "automation");

  const applyTemplate = (templateId: string) => {
    const t = BOT_TEMPLATES.find((x) => x.id === templateId);
    if (!t) return;
    setDraft({
      bot: { ...draft.bot, templateId, name: t.name, purpose: t.purpose, icon: t.icon ?? null },
      text: t.soul,
    });
  };

  // ── The box ───────────────────────────────────────────────────────────
  const insertText = useCallback(
    (insert: string) => {
      const cur = readNewChatDraft().text;
      setDraft({ text: `${cur}${cur && !/\s$/.test(cur) ? " " : ""}${insert} ` });
    },
    [setDraft]
  );
  const { attachments, remove, attachFiles, pick } = useComposerAttachments({
    initial: draft.attachments,
    projectRoot: project?.path ?? "",
    insertText,
  });
  useEffect(() => {
    if (attachments !== readNewChatDraft().attachments) setDraft({ attachments });
  }, [attachments, setDraft]);
  const dictating = useInlineDictation(inputRef);
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(MAX_TEXTAREA_HEIGHT, Math.max(48, el.scrollHeight))}px`;
  }, [draft.text, kind]);
  const dictation = useDictation();

  const text = draft.text.trim();
  const ready =
    kind === "session"
      ? Boolean(agent) && (text.length > 0 || attachments.length > 0)
      : kind === "orchestrator"
        ? Boolean(agent) && text.length > 0
        : kind === "automation"
          ? text.length > 0 && preview?.ok !== false
          : draft.bot.name.trim().length > 0;
  const canSend = ready && !sending && !missing;

  const send = async () => {
    if (!canSend) return;
    setSending(true);
    try {
      const adapterId = agent?.id ?? "";
      if (kind === "session") {
        await startSession({ projectId, adapterId, text, attachments, choices });
      } else if (kind === "orchestrator") {
        await startOrchestrator({ projectId, adapterId, brief: text, setup: draft.orchestrator, choices });
      } else if (kind === "automation") {
        await createAutomation({ projectId, adapterId, prompt: text, setup: draft.automation, choices });
      } else {
        await createBot({ adapterId, soul: draft.text, setup: draft.bot, choices });
      }
      clearNewChatDraft();
    } catch (e) {
      toast.error(errorMessage(e, `Couldn't create the ${look.label.toLowerCase()}`));
    } finally {
      setSending(false);
    }
  };

  const install = async () => {
    if (!missing || installing) return;
    setInstalling(true);
    try {
      await installAgentInTerminal(missing, paneId);
    } finally {
      setInstalling(false);
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send();
    }
  };

  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = [...e.clipboardData.files];
    if (kind !== "session" || files.length === 0) return;
    e.preventDefault();
    attachFiles(files);
  };

  const pickKind = (next: NewChatKind) => {
    remember({ kind: next });
    inputRef.current?.focus();
  };

  return (
    <div className="flex h-full w-full min-w-0 flex-col bg-panel" data-new-chat="">
      <div className="shrink-0 px-6 pt-4">
        <NewChatKindTabs kind={kind} onPick={pickKind} />
      </div>

      {/* Room for the scrollbar is kept either way, so switching kinds never shifts the page. */}
      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden [scrollbar-gutter:stable_both-edges]">
        <motion.div
          key={kind}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.14, ease: MOTION_EASE }}
          className="mx-auto flex min-h-full w-full max-w-2xl flex-col justify-center px-6 py-6"
        >
          {kind === "session" ? (
            <NewChatGreeting />
          ) : (
            <div className="flex flex-col gap-4">
              <div className="flex min-w-0 items-center gap-2.5">
                <look.Icon className="size-4 shrink-0 text-muted-foreground" />
                <h1 className="shrink-0 text-[15px] font-medium text-foreground">
                  New {look.label.toLowerCase()}
                </h1>
                <span className="truncate text-[12px] text-muted-foreground">{look.blurb}</span>
              </div>
              {kind === "orchestrator" ? (
                <OrchestratorSetup
                  roles={hireable}
                  value={draft.orchestrator}
                  onChange={(patch) => setDraft({ orchestrator: { ...draft.orchestrator, ...patch } })}
                />
              ) : kind === "automation" ? (
                <AutomationSetup
                  value={draft.automation}
                  onChange={(patch) => setDraft({ automation: { ...draft.automation, ...patch } })}
                  namePlaceholder={titleFromText(text)}
                  preview={preview}
                />
              ) : (
                <BotSetup
                  value={draft.bot}
                  onChange={(patch) => setDraft({ bot: { ...draft.bot, ...patch } })}
                  onTemplate={applyTemplate}
                />
              )}
            </div>
          )}
        </motion.div>
      </div>

      {/* Sized like the chat's own box, so the first message lands without it moving. */}
      <div className="mx-auto flex w-full max-w-3xl shrink-0 flex-col gap-1.5 px-4 pb-4 pt-1">
        <div className="flex min-h-8 items-center gap-1 px-1">
          {kind === "bot" ? (
            <span className="px-2 text-[12.5px] text-muted-foreground">Works across projects</span>
          ) : (
            <>
              <NewChatProjectPicker
                projects={projects}
                projectId={projectId}
                onPick={(id) => remember({ projectId: id || HOME_PICK })}
              />
              {branch ? (
                <span className="inline-flex h-7 max-w-[12rem] items-center gap-1.5 px-2 text-[12.5px] text-muted-foreground">
                  <GitBranch className="size-3.5 shrink-0" />
                  <span className="truncate">{branch}</span>
                </span>
              ) : null}
            </>
          )}
          <NewChatAgentPicker
            className="ml-auto"
            agents={options}
            agent={agent}
            defaultAdapterId={defaultAdapterId}
            onPick={(id) => remember({ agents: { ...memory.agents, [kind]: id } })}
          />
        </div>

        <div
          className={cn(
            "relative flex cursor-text flex-col gap-2 rounded-2xl border border-border/70 bg-composer px-4 pb-2.5 pt-3.5 transition-colors focus-within:border-border",
            dictating && "border-[color:var(--color-status-waiting)]"
          )}
          onClick={() => inputRef.current?.focus()}
        >
          <ComposerAttachments attachments={attachments} onRemove={remove} />
          {dictating && dictation.phase !== "idle" ? (
            <DictationView phase={dictation.phase} text={dictation.text} before={draft.text} className="-ml-1.5 -mt-1" />
          ) : null}
          <textarea
            ref={inputRef}
            data-new-chat="input"
            autoFocus
            value={draft.text}
            onChange={(e) => setDraft({ text: e.target.value })}
            onKeyDown={onKeyDown}
            onPaste={onPaste}
            rows={2}
            placeholder={look.placeholder}
            className={cn(
              "block w-full resize-none bg-transparent text-[13.5px] leading-relaxed text-foreground outline-none placeholder:text-muted-foreground/70",
              dictating && "sr-only"
            )}
          />

          {/* Clicks on the controls shouldn't pull focus into the textarea. */}
          <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
            {kind === "session" ? (
              <WithTooltip label="Attach images or files" side="top">
                <button
                  type="button"
                  aria-label="Attach images or files"
                  onClick={pick}
                  className={cn(ICON_BUTTON_CLASS, "-ml-1")}
                >
                  <Plus className="size-4" />
                </button>
              </WithTooltip>
            ) : null}
            {showMode ? <ChatModeChoice value={choices} onChange={setChoices} /> : null}
            <div className="flex-1" />
            {showModel && agent ? (
              <ChatModelChoice adapterId={agent.id} value={choices} onChange={setChoices} />
            ) : null}
            <WithTooltip label={dictating ? "Stop dictating" : "Dictate"} side="top">
              <button
                type="button"
                aria-label={dictating ? "Stop dictating" : "Dictate"}
                aria-pressed={dictating}
                onClick={() => void toggleDictation(inputRef.current)}
                className={cn(
                  ICON_BUTTON_CLASS,
                  "ml-1",
                  dictating && "text-[color:var(--color-status-waiting)]"
                )}
              >
                <Mic className="size-4" />
              </button>
            </WithTooltip>
            {missing ? (
              <WithTooltip label={missing.installCommand || `Install ${missing.name}`} side="top">
                <button
                  type="button"
                  onClick={() => void install()}
                  disabled={installing}
                  className="ml-1 inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-foreground px-3 text-[12px] font-medium text-background transition-opacity hover:opacity-85 disabled:opacity-60"
                >
                  {installing ? <Loader2 className="size-3.5 animate-spin" /> : <Download className="size-3.5" />}
                  {installing ? "Installing…" : "Install"}
                </button>
              </WithTooltip>
            ) : (
              <button
                type="button"
                onClick={() => void send()}
                disabled={!canSend}
                aria-label={kind === "session" ? "Send" : `Create ${look.label.toLowerCase()}`}
                title={kind === "session" ? "Send" : `Create ${look.label.toLowerCase()}`}
                className="ml-1 flex size-8 shrink-0 items-center justify-center rounded-full bg-foreground text-background transition-opacity hover:opacity-85 disabled:opacity-30"
              >
                {sending ? <Loader2 className="size-4 animate-spin" /> : <ArrowUp className="size-4" />}
              </button>
            )}
          </div>
        </div>
        {missing ? (
          <p className="px-2 text-[12px] text-muted-foreground">{missing.name} isn't installed on this Mac.</p>
        ) : null}
      </div>
    </div>
  );
}
