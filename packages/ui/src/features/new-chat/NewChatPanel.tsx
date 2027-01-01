import {
  useCallback,
  useEffect,
  useMemo,
  useRef, useState,
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
} from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUp, Download, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { IconButton } from "@/components/ui/icon-button";
import { WithTooltip } from "@/components/ui/tooltip";
import { AgentModelPicker, useModelPicker, type ChatBoosts } from "@/features/agent-choices";
import { ChatModeChoice } from "@/features/chat";
import { runAgentInstaller } from "@/features/agent-installs";
import { useAwayMachine, useMachine } from "@/lib/machines";
import { homeOnMachine } from "@/lib/machineNames";
import { MODE_LOOKS } from "@/features/chat/composer/modeLooks";
import { ComposerAttachments } from "@/features/chat/composer/ComposerAttachments";
import { useComposerAttachments } from "@/features/chat/composer/useComposerAttachments";
import { DictateButton, DictationView, useDictation, useInlineDictation } from "@/features/dictation";
import { Doodle, useDoodle } from "@/features/doodle";
import { PromptInput, usePromptInput, usePromptMenu, usePromptStash } from "@/features/prompt";
import { timingFromDraft, useScheduleExecution, useTimingPreview } from "@/features/schedules";
import { BOT_TEMPLATES } from "@/features/bots";
import type { GitWorktree } from "@/features/git/types";
import { hireableRoles, rosterRoleIds, useOrchestratorRolesOff, useOrchestratorsData } from "@/features/orchestrators";
import { checkoutId } from "@/lib/checkout";
import { createBranchWorktree, runWorktreeSetup } from "@/lib/createWorktree";
import { errorMessage } from "@/lib/errorMessage";
import { TAKES_FILES } from "@/lib/fileDrop";
import { addProjectFolder } from "@/lib/menuActions";
import { fade } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { ScheduleSetup } from "./ScheduleSetup";
import { BotSetup } from "./BotSetup";
import { DOODLE_PILL_CLASS } from "./chipClass";
import { markFirstRunDone, useIsFirstRun } from "./firstRun";
import { NewChatBranchField } from "./NewChatBranchField";
import { NewChatFirstRun } from "./NewChatFirstRun";
import { NewChatGreeting } from "./NewChatGreeting";
import { NEW_CHAT_KIND_LOOKS, NewChatKindTabs } from "./NewChatKindTabs";
import { MachineAwayBar, openMachineFolder } from "@/features/machines";
import { AccountPicker } from "@/features/agent-accounts";
import { NewChatMachinePicker } from "./NewChatMachinePicker";
import { NewChatProjectPicker } from "./NewChatProjectPicker";
import { NewChatWorktreePicker } from "./NewChatWorktreePicker";
import { clearNewChatDraft, onNewChatDraft, readNewChatDraft, writeNewChatDraft, type NewChatDraft } from "./newChatDraft";
import { titleFromText, type NewChatKind } from "./newChatMemory";
import { NEW_CHAT_TAB_ID, openNewChatTab } from "./newChatTab";
import { branchFromPrompt, canMakeWorktree, newWorktreeBranch, NO_NEW_WORKTREE, worktreeError } from "./newWorktree";
import { createSchedule, createBot, startSession, startOrchestrator } from "./sendNewChat";
import { OrchestratorSetup } from "./OrchestratorSetup";
import { useNewChatAgent } from "./useNewChatAgent";
import { useNewChatPlace } from "./useNewChatPlace";

const INPUT_ATTRIBUTES = { "data-new-chat": "input" } as const;
const NO_WORKTREES: GitWorktree[] = [];
const AUTO = MODE_LOOKS.auto;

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

  const { machineId, projects, projectId, project, worktrees, worktree, folder, branch, isRepo } = useNewChatPlace(draft);
  const { options, agent, pick, picked, defaults, choices, setChoices } = useNewChatAgent(draft, setDraft, machineId);
  const machine = useMachine(machineId || undefined);
  const away = useAwayMachine(machineId);
  const missing = !away && agent && !agent.installed ? agent : undefined;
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
  const canMake = canMakeWorktree(kind, { isRepo, branch });
  const makesWorktree = canMake && draft.newWorktree.on;
  const [branchError, setBranchError] = useState("");
  const branchRef = useRef<HTMLInputElement>(null);
  useEffect(() => setBranchError(""), [kind, projectId, makesWorktree]);
  const firstRun = useIsFirstRun();
  const pill = useDoodle() ? DOODLE_PILL_CLASS : undefined;

  const addProject = async () => {
    if (machineId) {
      openMachineFolder(machineId, (id) => setDraft({ projectId: id, worktree: "", newWorktree: NO_NEW_WORKTREE }));
      return;
    }
    const added = await addProjectFolder();
    if (added) setDraft({ projectId: added.id, worktree: "", newWorktree: NO_NEW_WORKTREE });
    inputRef.current?.focus();
  };

  // ── Each kind's settings ──────────────────────────────────────────────
  const { roles } = useOrchestratorsData();
  const hireable = useMemo(() => hireableRoles(roles), [roles]);
  const roleIds = rosterRoleIds(draft.orchestrator.roster, hireable, useOrchestratorRolesOff(projectId, kind === "orchestrator"));
  const timing = useMemo(() => timingFromDraft(draft.schedule.timing), [draft.schedule.timing]);
  const preview = useTimingPreview(timing, kind === "schedule");
  const execution = useScheduleExecution(
    { adapterId: agent?.id, sessionMode: draft.schedule.sessionMode, chat: choices },
    kind === "schedule"
  );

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
  const { attachments, add, setAttachments, remove, attachFiles, attachPaths, dropFiles, pick: pickFiles } = useComposerAttachments({
    initial: draft.attachments,
    projectRoot: folder,
    insertText,
  });
  useEffect(() => {
    if (attachments !== readNewChatDraft().attachments) setDraft({ attachments });
  }, [attachments, setDraft]);
  // Dropped on the window from outside (app/subscribeFileDrop).
  useEffect(() => {
    if (!canAttach) return;
    const onDropped = (e: Event) => {
      const { sessionId, paths } = (e as CustomEvent<{ sessionId?: string; paths?: string[] }>).detail ?? {};
      if (sessionId !== NEW_CHAT_TAB_ID || !paths?.length) return;
      attachPaths(paths);
      inputRef.current?.focus();
    };
    window.addEventListener("qterm:chat-drop", onDropped);
    return () => window.removeEventListener("qterm:chat-drop", onDropped);
  }, [canAttach, attachPaths, inputRef]);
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
  const canSend = ready && !sending && !missing && !away;

  /** The worktree it was asked for, made; null when it couldn't be, which is said by its branch. */
  const makeWorktree = async (): Promise<{ path: string; setupCommand: string } | null> => {
    const name = newWorktreeBranch(draft.text, draft.newWorktree);
    const made =
      name && project ? await createBranchWorktree(project, name, branch) : { ok: false as const, error: "Enter a valid branch name." };
    if (made.ok) return made;
    setBranchError(worktreeError(made.error));
    branchRef.current?.focus();
    return null;
  };

  const send = async () => {
    if (!canSend) return;
    setSending(true);
    try {
      const adapterId = agent?.id ?? "";
      const made = makesWorktree ? await makeWorktree() : null;
      if (makesWorktree && !made) return;
      // It is there now: sending again after a failure goes on in it.
      if (made) setDraft({ projectId, worktree: made.path, newWorktree: NO_NEW_WORKTREE });
      const cwd = made?.path ?? worktree;
      if (kind === "session") {
        await startSession({
          projectId,
          worktree: cwd,
          adapterId,
          inChat,
          text,
          attachments: canAttach ? attachments : [],
          choices: { permissionMode: defaults.permissionMode, ...choices },
          // Another machine has its own defaults: it is told all that is shown here.
          startedWith: machineId ? {} : defaults,
          boosts: draft.boosts[adapterId],
          accountId: draft.accounts[`${machineId}:${adapterId}`],
        });
      } else if (kind === "orchestrator") {
        await startOrchestrator({ projectId, worktree: cwd, adapterId, brief: text, roleIds, setup: draft.orchestrator, choices });
      } else if (kind === "schedule") {
        await createSchedule({ projectId, adapterId, prompt: text, setup: draft.schedule, choices });
      } else {
        await createBot({ adapterId, soul: draft.text, setup: draft.bot, choices });
      }
      markFirstRunDone();
      clearNewChatDraft();
      if (made) await runWorktreeSetup(projectId, made.path, made.setupCommand);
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
      await runAgentInstaller(missing.id, paneId ?? openNewChatTab(), machine?.id);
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
    if (canAttach) dropFiles(files);
    inputRef.current?.focus();
  };

  const pickKind = (next: NewChatKind, byPointer: boolean) => {
    setDraft({ kind: next });
    if (byPointer) inputRef.current?.focus();
  };

  return (
    <motion.div
      {...fade}
      className="@container/new-chat flex h-full w-full min-w-0 flex-col bg-panel"
      data-new-chat=""
      data-session-id={NEW_CHAT_TAB_ID}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) e.preventDefault();
      }}
      onDrop={onDrop}
    >
      <div className="shrink-0 px-6 pt-4 narrow:px-2.5 narrow:pt-2">
        <NewChatKindTabs kind={kind} onPick={pickKind} />
      </div>

      {/* Room for the scrollbar is kept either way, so switching kinds never shifts the page. */}
      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden [mask-image:linear-gradient(to_top,transparent,#000_20px)] [scrollbar-gutter:stable_both-edges]">
        {/* Fades from one kind to the next; the first comes with the tab. */}
        <AnimatePresence initial={false}>
          <motion.div
            key={kind}
            initial={fade.initial}
            animate={fade.animate}
            transition={fade.transition}
            className="mx-auto flex min-h-full w-full max-w-3xl flex-col justify-center px-6 py-6 narrow:px-3.5"
          >
            {kind === "session" ? (
              <div className="flex flex-col items-center gap-5">
                <NewChatGreeting />
                {firstRun ? <NewChatFirstRun onAdd={() => void addProject()} /> : null}
              </div>
            ) : (
              <div className="mx-auto flex w-full max-w-xl flex-col gap-5">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <h1 className="flex items-center gap-2 text-base font-semibold text-foreground">
                    <look.Icon className="size-4 shrink-0 text-muted-foreground" />
                    New {look.label.toLowerCase()}
                  </h1>
                  <p className="text-xs text-muted-foreground">{look.blurb}</p>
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
                    execution={execution}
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
        </AnimatePresence>
      </div>

      {/* Sized like the chat's own box, so the first message lands without it moving. */}
      <div className="mx-auto flex w-full max-w-5xl shrink-0 flex-col gap-1.5 px-6 pb-5 pt-1 narrow:px-2.5 narrow:pb-2">
        {/* Over the doodle, which gets the pointer between the buttons. */}
        <div className="pointer-events-none relative z-10 flex min-h-8 flex-wrap items-center gap-1 px-1 [&>*]:pointer-events-auto">
          {kind === "bot" ? (
            // Says what the box is for: "soul" means nothing to a newcomer.
            <span className={cn("inline-flex h-7 items-center px-2 text-sm text-muted-foreground", pill)}>
              Add a soul: who the bot is and how it works
            </span>
          ) : (
            <>
              {kind === "session" ? (
                <NewChatMachinePicker
                  machineId={machineId}
                  onPick={(id) =>
                    setDraft({
                      // This Mac again is wherever the sidebar is on it.
                      projectId: id ? homeOnMachine(id) : null,
                      worktree: "",
                      newWorktree: NO_NEW_WORKTREE,
                    })
                  }
                  className={pill}
                />
              ) : null}
              <NewChatProjectPicker
                projects={projects}
                projectId={projectId}
                onPick={(id) => setDraft({ projectId: id, worktree: "", newWorktree: NO_NEW_WORKTREE })}
                onAdd={() => void addProject()}
                className={pill}
              />
              <NewChatWorktreePicker
                branch={branch}
                worktrees={picksWorktree ? worktrees : NO_WORKTREES}
                value={worktree}
                onPick={(path) => setDraft({ projectId, worktree: path, newWorktree: NO_NEW_WORKTREE })}
                onNew={canMake ? () => setDraft({ newWorktree: { on: true, branch: null } }) : undefined}
                isNew={makesWorktree}
                className={pill}
              />
              {makesWorktree ? (
                <NewChatBranchField
                  ref={branchRef}
                  value={draft.newWorktree.branch ?? branchFromPrompt(draft.text)}
                  onChange={(name) => {
                    setBranchError("");
                    setDraft({ newWorktree: { on: true, branch: name } });
                  }}
                  onDone={() => inputRef.current?.focus()}
                  invalid={branchError !== ""}
                  className={pill}
                />
              ) : null}
            </>
          )}
        </div>

        {away ? <MachineAwayBar machine={away} note="What you write here is kept." /> : null}
        {/* On the box itself: takes back the column's gap. */}
        <div className="-mb-1.5">
          <Doodle place={kind === "session" ? "full" : "strip"} />
        </div>
        <div
          data-composer=""
          className={cn(
            "relative flex cursor-text flex-col gap-2 rounded-2xl border border-border/60 bg-composer px-4 pb-2.5 pt-3.5 transition-colors focus-within:border-border",
            dictating && "border-status-waiting"
          )}
          onClick={() => inputRef.current?.focus()}
          {...TAKES_FILES}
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
              autoFocus
              dataAttributes={INPUT_ATTRIBUTES}
              value={draft.text}
              onChange={(text, field) => {
                setDraft({ text });
                menu.track(field);
              }}
              onSelect={menu.track}
              onKeyDown={onKeyDown}
              onPaste={onPaste}
              rows={2}
              ariaLabel={kind === "bot" ? "Bot soul" : look.label}
              placeholder={look.placeholder}
              // About ten lines, as in the chat's own box; past that it scrolls.
              className="max-h-56 text-read leading-relaxed text-foreground"
            />
          </div>

          {/* Clicks on the controls shouldn't pull focus into the text. */}
          <div className="@container flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
            {canAttach ? (
              <IconButton label="Attach images or files" size="md" className="-ml-1" onClick={pickFiles}>
                <Plus />
              </IconButton>
            ) : null}
            {stash.button}
            {kind === "bot" || kind === "orchestrator" ? (
              <span
                title={kind === "bot" ? "A bot always runs in Auto" : "An orchestrator always runs in Auto"}
                className={cn("inline-flex h-7 items-center gap-1.5 px-1.5 text-sm font-medium", AUTO.tone)}
              >
                <AUTO.Icon className="size-3.5" />
                {AUTO.label}
              </span>
            ) : inChat && (kind !== "schedule" || execution?.chat !== false) ? (
              <ChatModeChoice agent={agent} value={choices} onChange={setChoices} />
            ) : null}
            <div className="flex-1" />
            {agent && kind === "session" ? (
              <AccountPicker
                adapterId={agent.id}
                machineId={machineId}
                value={draft.accounts[`${machineId}:${agent.id}`]}
                backTo={inputRef}
                onPick={(id) => setDraft({ accounts: { ...draft.accounts, [`${machineId}:${agent.id}`]: id } })}
              />
            ) : null}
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
                  className="ml-1 inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-foreground px-3 text-xs font-medium text-background transition-opacity focus-ring hover:opacity-85 disabled:opacity-60"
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
                className="ml-1 flex size-8 shrink-0 items-center justify-center rounded-full bg-foreground text-background transition-[opacity,scale] focus-ring hover:opacity-85 active:scale-[0.96] disabled:opacity-30"
              >
                {sending ? <Loader2 className="size-4 animate-spin" /> : <ArrowUp className="size-4" />}
              </button>
            )}
          </div>
        </div>
        {branchError ? (
          <p role="alert" title={branchError} className="truncate px-2 text-xs text-destructive">
            {branchError}
          </p>
        ) : null}
        {missing ? (
          <p className="px-2 text-xs text-muted-foreground">{missing.name} isn't installed on {machine?.name ?? "this Mac"}.</p>
        ) : null}
      </div>
    </motion.div>
  );
}
