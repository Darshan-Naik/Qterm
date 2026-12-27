import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
} from "react";
import { motion } from "motion/react";
import { ArrowUp, Download, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { ProviderPicker } from "@/components/agent/ProviderPicker";
import { WithTooltip } from "@/components/ui/tooltip";
import { ChatModeChoice, ChatModelChoice } from "@/features/chat";
import { runAgentInstaller } from "@/features/agent-installs";
import { MODE_LOOKS } from "@/features/chat/composer/modeLooks";
import { ComposerAttachments } from "@/features/chat/composer/ComposerAttachments";
import { useComposerAttachments } from "@/features/chat/composer/useComposerAttachments";
import { DictateButton, DictationView, useDictation, useInlineDictation } from "@/features/dictation";
import { Doodle } from "@/features/doodle";
import { usePromptMenu } from "@/features/prompt";
import { scheduleFromDraft, useSchedulePreview } from "@/features/automations";
import { BOT_TEMPLATES } from "@/features/bots";
import type { GitWorktree } from "@/features/git/types";
import { hireableRoles, rosterRoleIds, useOrchestratorRolesOff, useOrchestratorsData } from "@/features/orchestrators";
import { checkoutId } from "@/lib/checkout";
import { errorMessage } from "@/lib/errorMessage";
import { MOTION_EASE } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { AutomationSetup } from "./AutomationSetup";
import { BotSetup } from "./BotSetup";
import { NewChatGreeting } from "./NewChatGreeting";
import { NEW_CHAT_KIND_LOOKS, NewChatKindTabs } from "./NewChatKindTabs";
import { NewChatProjectPicker } from "./NewChatProjectPicker";
import { NewChatWorktreePicker } from "./NewChatWorktreePicker";
import { clearNewChatDraft, onNewChatDraft, readNewChatDraft, writeNewChatDraft, type NewChatDraft } from "./newChatDraft";
import { titleFromText, type NewChatKind } from "./newChatMemory";
import { openNewChatTab } from "./newChatTab";
import { createAutomation, createBot, startSession, startOrchestrator } from "./sendNewChat";
import { OrchestratorSetup } from "./OrchestratorSetup";
import { useNewChatAgent } from "./useNewChatAgent";
import { useNewChatPlace } from "./useNewChatPlace";

/** About ten lines, as in the chat's own box; past that it scrolls. */
const MAX_TEXTAREA_HEIGHT = 224;

const NO_WORKTREES: GitWorktree[] = [];
const AUTO = MODE_LOOKS.auto;

const ICON_BUTTON_CLASS =
  "flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground disabled:opacity-40";

/**
 * The New tab: a prompt box that starts a session, orchestrator, automation or bot
 * in a picked project and agent. Nothing is made until it is sent; then what
 * it made takes this tab's place. The workspace shows it too while no tab is
 * open, and then it has no pane.
 */
export function NewChatPanel({ paneId }: { paneId?: string }) {
  const [draft, setDraftState] = useState<NewChatDraft>(readNewChatDraft);
  const setDraft = useCallback((patch: Partial<NewChatDraft>) => {
    setDraftState((current) => {
      const next = { ...current, ...patch };
      writeNewChatDraft(next);
      return next;
    });
  }, []);
  useEffect(() => onNewChatDraft(setDraftState), []);
  const [sending, setSending] = useState(false);
  const [installing, setInstalling] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const { kind } = draft;
  const look = NEW_CHAT_KIND_LOOKS[kind];

  const { projects, projectId, project, worktrees, worktree, folder, branch } = useNewChatPlace(draft);
  const { options, agent, pick: pickAgent, defaultAdapterId, defaults, choices, setChoices } = useNewChatAgent(draft, setDraft);
  const missing = agent && !agent.installed ? agent : undefined;
  // Some agents only have a terminal interface: their session opens in one.
  const inChat = Boolean(agent?.chat);
  const canAttach = kind === "session" && inChat;
  // An automation runs in the project itself, whichever checkouts it has.
  const picksWorktree = kind === "session" || kind === "orchestrator";

  // ── Each kind's settings ──────────────────────────────────────────────
  const { roles } = useOrchestratorsData();
  const hireable = useMemo(() => hireableRoles(roles), [roles]);
  const roleIds = rosterRoleIds(draft.orchestrator.roster, hireable, useOrchestratorRolesOff(projectId, kind === "orchestrator"));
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
    projectRoot: folder,
    insertText,
  });
  useEffect(() => {
    if (attachments !== readNewChatDraft().attachments) setDraft({ attachments });
  }, [attachments, setDraft]);
  const menu = usePromptMenu({
    value: draft.text,
    onChange: (next) => setDraft({ text: next }),
    inputRef,
    checkout: projectId ? checkoutId(projectId, picksWorktree ? worktree : "") : undefined,
    folder: picksWorktree ? folder : project?.path,
    adapterId: agent?.id,
    // A bot's box holds who it is, not a prompt.
    enabled: kind !== "bot",
  });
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
      ? Boolean(agent) && (text.length > 0 || (canAttach && attachments.length > 0))
      : kind === "orchestrator"
        ? Boolean(agent) && text.length > 0 && hireable.length > 0
        : kind === "automation"
          ? Boolean(agent) && text.length > 0 && preview?.ok === true
          : draft.bot.name.trim().length > 0;
  const canSend = ready && !sending && !missing;

  const send = async () => {
    if (!canSend) return;
    setSending(true);
    try {
      const adapterId = agent?.id ?? "";
      if (kind === "session") {
        await startSession({
          projectId,
          worktree,
          adapterId,
          inChat,
          text,
          attachments: canAttach ? attachments : [],
          choices,
          startedWith: defaults,
        });
      } else if (kind === "orchestrator") {
        await startOrchestrator({ projectId, worktree, adapterId, brief: text, roleIds, setup: draft.orchestrator, choices });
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
      // The installer opens beside it, so without a tab it takes one.
      await runAgentInstaller(missing.id, paneId ?? openNewChatTab());
    } finally {
      setInstalling(false);
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (menu.handleKey(e)) return;
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send();
    }
  };

  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = [...e.clipboardData.files];
    if (!canAttach || files.length === 0) return;
    e.preventDefault();
    attachFiles(files);
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    const files = [...e.dataTransfer.files];
    if (files.length === 0) return;
    // Never let the window open a dropped file in place of the app.
    e.preventDefault();
    if (canAttach) attachFiles(files);
    inputRef.current?.focus();
  };

  const pickKind = (next: NewChatKind) => {
    setDraft({ kind: next });
    inputRef.current?.focus();
  };

  return (
    <div
      className="flex h-full w-full min-w-0 flex-col bg-panel"
      data-new-chat=""
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) e.preventDefault();
      }}
      onDrop={onDrop}
    >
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
                  roleIds={roleIds}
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
        {/* Over the doodle, which gets the pointer between the buttons. */}
        <div className="pointer-events-none relative z-10 flex min-h-8 items-center gap-1 px-1 [&>*]:pointer-events-auto">
          {kind === "bot" ? (
            <span className="px-2 text-[12.5px] text-muted-foreground">Works across projects</span>
          ) : (
            <>
              <NewChatProjectPicker
                projects={projects}
                projectId={projectId}
                onPick={(id) => setDraft({ projectId: id, worktree: "" })}
              />
              <NewChatWorktreePicker
                branch={branch}
                worktrees={picksWorktree ? worktrees : NO_WORKTREES}
                value={worktree}
                onPick={(path) => setDraft({ projectId, worktree: path })}
              />
            </>
          )}
          <ProviderPicker
            className="ml-auto"
            look="chip"
            side="top"
            align="end"
            providers={options}
            value={agent?.id ?? ""}
            defaultId={defaultAdapterId}
            onChange={pickAgent}
            renderExtra={(a) =>
              a.chat ? null : (
                <span className="shrink-0 rounded bg-secondary px-1 py-0.5 text-[9.5px] font-medium uppercase tracking-wider text-muted-foreground">
                  CLI
                </span>
              )
            }
          />
        </div>

        {/* On the box itself: takes back the column's gap. */}
        <div className="-mb-1.5">
          <Doodle />
        </div>
        <div
          className={cn(
            "relative flex cursor-text flex-col gap-2 rounded-2xl border border-border/70 bg-composer px-4 pb-2.5 pt-3.5 transition-colors focus-within:border-border",
            dictating && "border-[color:var(--color-status-waiting)]"
          )}
          onClick={() => inputRef.current?.focus()}
        >
          {menu.popup}
          {menu.chips}
          {canAttach ? <ComposerAttachments attachments={attachments} onRemove={remove} /> : null}
          {dictating && dictation.phase !== "idle" ? (
            <DictationView phase={dictation.phase} text={dictation.text} before={draft.text} className="-ml-1.5 -mt-1" />
          ) : null}
          <textarea
            ref={inputRef}
            data-new-chat="input"
            autoFocus
            value={draft.text}
            onChange={(e) => {
              setDraft({ text: e.target.value });
              menu.track(e.target);
            }}
            onSelect={(e) => menu.track(e.currentTarget)}
            {...menu.inputProps}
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
            {canAttach ? (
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
            {kind === "bot" || kind === "orchestrator" ? (
              <span
                title={kind === "bot" ? "A bot always runs in Auto" : "An orchestrator always runs in Auto"}
                className={cn("inline-flex h-7 items-center gap-1.5 px-1.5 text-[12.5px] font-medium", AUTO.tone)}
              >
                <AUTO.Icon className="size-3.5" />
                {AUTO.label}
              </span>
            ) : inChat ? (
              <ChatModeChoice value={choices} onChange={setChoices} />
            ) : null}
            <div className="flex-1" />
            {inChat && agent ? (
              <ChatModelChoice adapterId={agent.id} value={choices} onChange={setChoices} />
            ) : null}
            <DictateButton inputRef={inputRef} className="ml-1" />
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
