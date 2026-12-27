import {
  useCallback,
  useEffect,
  useMemo,
  useRef, useState,
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
} from "react";
import { motion } from "motion/react";
import { ArrowUp, Download, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { WithTooltip } from "@/components/ui/tooltip";
import { AgentModelPicker, useModelPicker, type ChatBoosts } from "@/features/agent-choices";
import { ChatModeChoice } from "@/features/chat";
import { runAgentInstaller } from "@/features/agent-installs";
import { MODE_LOOKS } from "@/features/chat/composer/modeLooks";
import { ComposerAttachments } from "@/features/chat/composer/ComposerAttachments";
import { useComposerAttachments } from "@/features/chat/composer/useComposerAttachments";
import { DictateButton, DictationView, useDictation, useInlineDictation } from "@/features/dictation";
import { Doodle } from "@/features/doodle";
import { PromptInput, usePromptInput, usePromptMenu, usePromptStash } from "@/features/prompt";
import { timingFromDraft, useTimingPreview } from "@/features/schedules";
import { BOT_TEMPLATES } from "@/features/bots";
import type { GitWorktree } from "@/features/git/types";
import { hireableRoles, rosterRoleIds, useOrchestratorRolesOff, useOrchestratorsData } from "@/features/orchestrators";
import { checkoutId } from "@/lib/checkout";
import { errorMessage } from "@/lib/errorMessage";
import { MOTION_EASE } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { ScheduleSetup } from "./ScheduleSetup";
import { BotSetup } from "./BotSetup";
import { NewChatGreeting } from "./NewChatGreeting";
import { NEW_CHAT_KIND_LOOKS, NewChatKindTabs } from "./NewChatKindTabs";
import { NewChatProjectPicker } from "./NewChatProjectPicker";
import { NewChatWorktreePicker } from "./NewChatWorktreePicker";
import { clearNewChatDraft, onNewChatDraft, readNewChatDraft, writeNewChatDraft, type NewChatDraft } from "./newChatDraft";
import { titleFromText, type NewChatKind } from "./newChatMemory";
import { openNewChatTab } from "./newChatTab";
import { createSchedule, createBot, startSession, startOrchestrator } from "./sendNewChat";
import { OrchestratorSetup } from "./OrchestratorSetup";
import { useNewChatAgent } from "./useNewChatAgent";
import { useNewChatPlace } from "./useNewChatPlace";

const INPUT_ATTRIBUTES = { "data-new-chat": "input" } as const;
const NO_WORKTREES: GitWorktree[] = [];
const AUTO = MODE_LOOKS.auto;

const ICON_BUTTON_CLASS =
  "flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground disabled:opacity-40";

/**
 * The New tab: a prompt box that starts a session, orchestrator, schedule or bot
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
  const { inputRef, elementRef } = usePromptInput();
  const { kind } = draft;
  const look = NEW_CHAT_KIND_LOOKS[kind];

  const { projects, projectId, project, worktrees, worktree, folder, branch } = useNewChatPlace(draft);
  const { options, agent, pick, picked, defaults, choices, setChoices } = useNewChatAgent(draft, setDraft);
  const missing = agent && !agent.installed ? agent : undefined;
  const boostsRef = useRef({ agentId: "", boosts: draft.boosts });
  boostsRef.current = { agentId: agent?.id ?? "", boosts: draft.boosts };
  const setBoosts = useCallback(
    (next: ChatBoosts) => setDraft({ boosts: { ...boostsRef.current.boosts, [boostsRef.current.agentId]: next } }),
    [setDraft]
  );
  // Some agents only have a terminal interface: their session opens in one.
  const inChat = Boolean(agent?.chat);
  const canAttach = kind === "session" && inChat;
  // A schedule runs in the project itself, whichever checkouts it has.
  const picksWorktree = kind === "session" || kind === "orchestrator";

  // ── Each kind's settings ──────────────────────────────────────────────
  const { roles } = useOrchestratorsData();
  const hireable = useMemo(() => hireableRoles(roles), [roles]);
  const roleIds = rosterRoleIds(draft.orchestrator.roster, hireable, useOrchestratorRolesOff(projectId, kind === "orchestrator"));
  const timing = useMemo(() => timingFromDraft(draft.schedule.timing), [draft.schedule.timing]);
  const preview = useTimingPreview(timing, kind === "schedule");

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
  const { attachments, add, setAttachments, remove, attachFiles, pick: pickFiles } = useComposerAttachments({
    initial: draft.attachments,
    projectRoot: folder,
    insertText,
  });
  useEffect(() => {
    if (attachments !== readNewChatDraft().attachments) setDraft({ attachments });
  }, [attachments, setDraft]);
  const modelPicker = useModelPicker(inputRef);
  const menu = usePromptMenu({
    value: draft.text,
    onChange: (next) => setDraft({ text: next }),
    inputRef,
    checkout: projectId ? checkoutId(projectId, picksWorktree ? worktree : "") : undefined,
    folder: picksWorktree ? folder : project?.path,
    adapterId: agent?.id,
    onPickModel: agent ? modelPicker.show : undefined,
    // A bot's box holds who it is, not a prompt.
    enabled: kind !== "bot",
  });
  const dictating = useInlineDictation(elementRef);
  const dictation = useDictation();

  const stash = usePromptStash({
    inputRef,
    read: () => {
      const { text, attachments } = readNewChatDraft();
      if (!text.trim() && attachments.length === 0) return null;
      return { text, attachments: attachments.map(({ name, mediaType, data }) => ({ name, mediaType, data })) };
    },
    clear: () => {
      setDraft({ text: "" });
      setAttachments([]);
    },
    restore: (stashed) => {
      const { text } = readNewChatDraft();
      const files = stashed.attachments.map((a) => ({ ...a, id: crypto.randomUUID() }));
      // Comments that went with it stay as the text they are sent as: there is
      // no session yet for them to be attached to. Only a session takes files.
      setDraft({
        text: text.trim() ? `${stashed.text}\n${text}` : stashed.text,
        ...(files.length > 0 && !canAttach ? { kind: "session" } : {}),
      });
      add(files);
      inputRef.current?.focus();
    },
    projectId: projectId ?? undefined,
  });

  const text = draft.text.trim();
  const ready =
    kind === "session"
      ? Boolean(agent) && (text.length > 0 || (canAttach && attachments.length > 0))
      : kind === "orchestrator"
        ? Boolean(agent) && text.length > 0 && hireable.length > 0
        : kind === "schedule"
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
          boosts: draft.boosts[adapterId],
        });
      } else if (kind === "orchestrator") {
        await startOrchestrator({ projectId, worktree, adapterId, brief: text, roleIds, setup: draft.orchestrator, choices });
      } else if (kind === "schedule") {
        await createSchedule({ projectId, adapterId, prompt: text, setup: draft.schedule, choices });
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

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (menu.handleKey(e) || stash.handleKey(e)) return;
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void send();
    }
  };

  const onPaste = (e: ClipboardEvent<HTMLElement>) => {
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
              ) : kind === "schedule" ? (
                <ScheduleSetup
                  value={draft.schedule}
                  onChange={(patch) => setDraft({ schedule: { ...draft.schedule, ...patch } })}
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
          {canAttach ? <ComposerAttachments attachments={attachments} onRemove={remove} /> : null}
          {dictating && dictation.phase !== "idle" ? (
            <DictationView phase={dictation.phase} text={dictation.text} before={draft.text} className="-ml-1.5 -mt-1" />
          ) : null}
          <div className={cn("flex", dictating && "sr-only")}>
            <PromptInput
              {...menu.inputProps}
              ref={inputRef}
              dataAttributes={INPUT_ATTRIBUTES}
              autoFocus
              value={draft.text}
              onChange={(text, field) => {
                setDraft({ text });
                menu.track(field);
              }}
              onSelect={menu.track}
              onKeyDown={onKeyDown}
              onPaste={onPaste}
              rows={2}
              ariaLabel={look.label}
              placeholder={look.placeholder}
              // About ten lines, as in the chat's own box; past that it scrolls.
              className="max-h-56 text-[13.5px] leading-relaxed text-foreground"
            />
          </div>

          {/* Clicks on the controls shouldn't pull focus into the text. */}
          <div className="@container flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
            {canAttach ? (
              <WithTooltip label="Attach images or files" side="top">
                <button
                  type="button"
                  aria-label="Attach images or files"
                  onClick={pickFiles}
                  className={cn(ICON_BUTTON_CLASS, "-ml-1")}
                >
                  <Plus className="size-4" />
                </button>
              </WithTooltip>
            ) : null}
            {stash.button}
            {kind === "bot" || kind === "orchestrator" ? (
              <span
                title={kind === "bot" ? "A bot always runs in Auto" : "An orchestrator always runs in Auto"}
                className={cn("inline-flex h-7 items-center gap-1.5 px-1.5 text-[12.5px] font-medium", AUTO.tone)}
              >
                <AUTO.Icon className="size-3.5" />
                {AUTO.label}
              </span>
            ) : inChat ? (
              <ChatModeChoice agent={agent} value={choices} onChange={setChoices} />
            ) : null}
            <div className="flex-1" />
            {agent ? (
              <AgentModelPicker
                control={modelPicker.control}
                agents={options}
                value={picked}
                onChange={pick}
                boosts={kind === "session" ? draft.boosts[agent.id] : undefined}
                onBoosts={kind === "session" && inChat ? setBoosts : undefined}
              />
            ) : null}
            <DictateButton inputRef={elementRef} className="ml-1" />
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
