import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from "react";
import { ArrowUp, MessagesSquare, Plus, Square } from "lucide-react";
import { toast } from "sonner";
import { WithTooltip } from "@/components/ui/tooltip";
import { browserProjectOf, toggleBrowserPanel } from "@/features/browser";
import { AgentModelPicker, useModelPicker, type AgentPick, type ChatBoosts, type PickedPart } from "@/features/agent-choices";
import { DictateButton, useInlineDictation } from "@/features/dictation";
import { Doodle, type DoodlePlace } from "@/features/doodle";
import {
  namesOf,
  PromptInput,
  usePromptInput,
  usePromptMenu,
  usePromptStash,
  type PromptCommand,
  type PromptDraft,
} from "@/features/prompt";
import { packReviewNotes, unpackReviewNotes } from "@/features/review/noteText";
import { newNoteId, type ReviewNote } from "@/features/review/reviewNotes";
import type { AgentAdapter } from "@/hooks/useAgentAdapters";
import { TAKES_FILES } from "@/lib/fileDrop";
import { sessionCheckout } from "@/lib/checkout";
import { errorMessage as errorText } from "@/lib/errorMessage";
import { cn } from "@/lib/utils";
import { uiStore, useUI } from "@/store/ui";
import { ChatContextMeter } from "./ChatContextMeter";
import { ComposerAttachments } from "./composer/ComposerAttachments";
import { ComposerDictationView } from "./composer/ComposerDictationView";
import { ComposerGlow } from "./composer/ComposerGlow";
import { ComposerModePicker } from "./composer/ComposerModePicker";
import { ComposerQueue } from "./composer/ComposerQueue";
import { appendText, type ComposerAttachment } from "./composer/attachments";
import { readDraft, writeDraft } from "./composer/composerDrafts";
import { enterAction, escapeAction, recallAction, tabAction } from "./composer/composerKeys";
import { useComposerAttachments } from "./composer/useComposerAttachments";
import type {
  ChatCommand,
  ChatImage,
  ChatMidTurnChanges,
  ChatModelOption,
  ChatQueuedMessage,
  ChatTakenMessage,
} from "./types";

/** The box's rounding (rounded-2xl), for the glow to follow. */
const BOX_RADIUS = 16;

const ICON_BUTTON_CLASS =
  "flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-hover hover:text-foreground disabled:opacity-40";

const NO_COMMANDS: ChatCommand[] = [];
const NO_APP_COMMANDS: PromptCommand[] = [];
const SIDE_CHAT_ITEM: PromptCommand = {
  name: "btw",
  description: "Ask a side question without interrupting",
  argumentHint: "<question>",
  app: true,
};
const ORCHESTRATE_ITEM: PromptCommand = {
  name: "orchestrate",
  description: "Turn this chat into an orchestrator with a team",
  argumentHint: "<goal>",
  app: true,
};
const CHROME_ITEM: PromptCommand = { name: "chrome", description: "Toggle the built-in browser panel", app: true };
const NO_HISTORY: string[] = [];
const NO_AGENTS: AgentAdapter[] = [];
const SIDE_CHAT_COMMAND = /^\/btw(?:\s+([\s\S]*))?$/i;
const ORCHESTRATE_COMMAND = /^\/orchestrate(?:\s+([\s\S]*))?$/i;
const CHROME_COMMAND = /^\/chrome(?:\s+([\s\S]*))?$/i;

export type ChatComposerHandle = {
  setText: (next: string) => void;
  getText: () => string;
  focus: () => void;
  /** With the comments on a diff its tags stand for, if any. */
  insertText: (inserted: string, notes?: readonly ReviewNote[]) => void;
  attachPaths: (paths: string[]) => void;
  dropFiles: (files: File[]) => void;
};

const toImages = (attachments: ComposerAttachment[]): ChatImage[] =>
  attachments.map(({ mediaType, data }) => ({ mediaType, data }));

const fromTaken = (taken: ChatTakenMessage): PromptDraft => ({
  text: taken.text,
  attachments: (taken.images || []).map((img, i) => ({
    name: img.mediaType === "application/pdf" ? `document-${i + 1}.pdf` : "image",
    mediaType: img.mediaType,
    data: img.data,
  })),
});

type ChatComposerProps = {
  sessionKey?: string;
  /** Project whose files @ mentions search. None: no mentions. */
  projectId?: string;
  adapterId?: string;
  disabled?: boolean;
  modeLocked?: boolean;
  working?: boolean;
  /** Paused on an approval: the turn is the user's. */
  waiting?: boolean;
  suggestion?: string;
  activity?: string;
  commands?: ChatCommand[];
  userHistory?: string[];
  permissionMode?: string;
  model?: string;
  effort?: string;
  boosts?: ChatBoosts;
  models?: ChatModelOption[];
  /** The agents it can run on: its own, and those it can be moved to. */
  agents?: readonly AgentAdapter[];
  contextUsed?: number;
  contextMax?: number;
  /** Messages waiting for the turn to end. Given: sending while busy queues. */
  queued?: ChatQueuedMessage[];
  /** A message sent mid-turn joins that turn; Tab queues it instead. */
  steers?: boolean;
  /** Which settings the agent applies to a turn under way. */
  midTurn?: ChatMidTurnChanges;
  /** The agent left something running in the background. */
  backgroundWork?: boolean;
  /** Images and PDFs can go with a message. */
  attachments?: boolean;
  /** Glow while the agent works and while dictating. */
  glow?: boolean;
  /** How the occasion's doodle stands on the box. None: it doesn't. */
  doodle?: DoodlePlace;
  sideOpen?: boolean;
  compact?: boolean;
  autoFocus?: boolean;
  placeholder?: string;
  /** Buttons app extensions add, after the attach button. */
  toolbarActions?: ReactNode;
  composerRef?: Ref<ChatComposerHandle>;
  /** Told whether the box holds nothing: no text or file, no queued message, no dictation under way. */
  onEmptyChange?: (empty: boolean) => void;
  onPermissionMode?: (mode: string) => void;
  onModel?: (model: string) => void;
  onEffort?: (effort: string) => void;
  onBoosts?: (boosts: ChatBoosts) => void;
  /** Another agent picked to answer the next message, or the chat's own again. */
  onPickAgent?: (pick: AgentPick) => void;
  onToggleSide?: () => void;
  /** Ask a side question (/btw) — works even while the main agent is busy. */
  onSideChat?: (question: string) => void;
  /** Turn the chat into an orchestrator (/orchestrate); without a goal it carries on with its work. */
  onOrchestrate?: (goal: string) => void;
  /** queue: hold it for after the turn rather than steering it in. */
  onSend: (text: string, images: ChatImage[], opts?: { queue?: boolean }) => unknown;
  /** Sends the answer the agent recommends to its question: ⌘⏎ with nothing written. */
  onSendRecommended?: () => void;
  onInterrupt?: () => void;
  onSendQueuedNow?: (id: string) => void;
  onReorderQueued?: (ids: string[]) => void;
  onGroupQueued?: (id: string, grouped: boolean) => void;
  onRemoveQueued?: (id: string) => void;
  onTakeQueued?: (id: string) => Promise<ChatTakenMessage | null>;
  /** Stops the agent and hands back its last message if it hadn't used it. */
  onRetract?: () => Promise<ChatTakenMessage | null>;
};

export function ChatComposer({
  sessionKey,
  projectId,
  adapterId = "",
  disabled,
  modeLocked = false,
  working = false,
  waiting = false,
  suggestion,
  commands = NO_COMMANDS,
  userHistory = NO_HISTORY,
  permissionMode,
  model,
  effort,
  boosts,
  models = [],
  agents = NO_AGENTS,
  contextUsed,
  contextMax,
  queued,
  steers = false,
  midTurn,
  backgroundWork = false,
  attachments: canAttach = false,
  glow = false,
  doodle,
  sideOpen,
  compact = false,
  autoFocus = false,
  placeholder,
  toolbarActions,
  composerRef,
  onEmptyChange,
  onPermissionMode,
  onModel,
  onEffort,
  onBoosts,
  onPickAgent,
  onToggleSide,
  onSideChat,
  onOrchestrate,
  onSend,
  onSendRecommended,
  onInterrupt,
  onSendQueuedNow,
  onReorderQueued,
  onGroupQueued,
  onRemoveQueued,
  onTakeQueued,
  onRetract,
}: ChatComposerProps) {
  const [text, setText] = useState(() => readDraft(sessionKey).text);
  // Comments on a diff that go with this message, each a tag in its text.
  const [notes, setNotes] = useState(() => readDraft(sessionKey).notes);
  const [recallIdx, setRecallIdx] = useState(-1);
  const savedDraftRef = useRef("");
  const { inputRef, elementRef } = usePromptInput();
  const dictating = useInlineDictation(elementRef);
  const busy = working || waiting;
  const canQueue = queued !== undefined;

  const sessionCwd = useUI((s) => (sessionKey ? s.sessions.find((x) => x.id === sessionKey)?.cwd : undefined));
  const projectPath = useUI((s) => (projectId ? s.projects.find((p) => p.id === projectId)?.path || "" : ""));
  // What a file is mentioned from: where the agent runs, which may be a worktree.
  const projectRoot = (projectId && sessionCwd) || projectPath;
  const checkout = useUI((s) => {
    const session = projectId && sessionKey ? s.sessions.find((x) => x.id === sessionKey) : undefined;
    return (session && sessionCheckout(session)) || projectId;
  });

  const insertText = useCallback(
    (inserted: string, withNotes: readonly ReviewNote[] = []) => {
      if (withNotes.length > 0) setNotes((cur) => [...cur, ...withNotes]);
      setText((cur) => appendText(cur, inserted));
      inputRef.current?.focus();
    },
    [inputRef]
  );

  /** A message as it was sent, as a draft: its comments become tags again. */
  const toDraft = useCallback(
    (sent: string) =>
      unpackReviewNotes(sent, (note) => {
        const kept = { ...note, id: newNoteId() };
        setNotes((cur) => [...cur, kept]);
        return kept.id;
      }),
    []
  );

  const { attachments, setAttachments, add, remove, attachFiles, attachPaths, pick } = useComposerAttachments({
    initial: readDraft(sessionKey).attachments,
    projectRoot,
    insertText,
  });

  const toggleChrome = useCallback(() => {
    const targetProjectId = projectId || browserProjectOf(uiStore.get());
    const opened = toggleBrowserPanel(targetProjectId);
    toast.info(opened ? "Browser opened" : "Browser closed");
  }, [projectId]);

  const canOrchestrate = !!onOrchestrate;
  // The app's own commands, sent like the agent's but carried out here.
  const appCommands = useMemo(() => {
    if (compact) return NO_APP_COMMANDS;
    return [
      ...(onSideChat ? [SIDE_CHAT_ITEM] : []),
      ...(canOrchestrate ? [ORCHESTRATE_ITEM] : []),
      { ...CHROME_ITEM, run: toggleChrome },
    ];
  }, [compact, onSideChat, canOrchestrate, toggleChrome]);
  const queuedNames = useMemo(() => namesOf(commands), [commands]);
  const canPickModel = !compact && !!onModel && !!adapterId && !disabled;
  const modelPicker = useModelPicker(inputRef);
  const menu = usePromptMenu({
    value: text,
    onChange: (next) => {
      setText(next);
      setRecallIdx(-1);
    },
    inputRef,
    checkout,
    folder: sessionCwd || undefined,
    adapterId,
    sessionId: sessionKey,
    commands,
    appCommands,
    onPickModel: canPickModel ? modelPicker.show : undefined,
    notes,
    enabled: !disabled,
  });

  // Another session's composer: swap to its draft.
  const ownerRef = useRef(sessionKey);
  useEffect(() => {
    if (ownerRef.current === sessionKey) return;
    ownerRef.current = sessionKey;
    const draft = readDraft(sessionKey);
    setText(draft.text);
    setNotes(draft.notes);
    setAttachments(draft.attachments);
    setRecallIdx(-1);
    savedDraftRef.current = "";
  }, [sessionKey, setAttachments]);

  const dropFiles = useCallback(
    (files: File[]) => {
      if (!canAttach || files.length === 0) return;
      const attachable: File[] = [];
      const paths: string[] = [];
      const fallbackMentions: string[] = [];
      for (const file of files) {
        const fsPath = (file as File & { path?: string }).path;
        if (fsPath) {
          paths.push(fsPath);
          continue;
        }
        const isAttachable =
          file.type === "application/pdf" ||
          file.type.startsWith("image/") ||
          /\.(png|jpe?g|gif|webp|pdf)$/i.test(file.name);
        if (isAttachable) {
          attachable.push(file);
        } else if (file.name) {
          fallbackMentions.push(`@${/\s/.test(file.name) ? `"${file.name}"` : file.name}`);
        }
      }
      if (paths.length) attachPaths(paths);
      if (attachable.length) attachFiles(attachable);
      if (fallbackMentions.length) insertText(fallbackMentions.join(" "));
    },
    [canAttach, attachPaths, attachFiles, insertText]
  );

  useImperativeHandle(composerRef, () => ({
    setText: (next: string) => {
      setText(toDraft(next));
      setRecallIdx(-1);
    },
    getText: () => text,
    focus: () => inputRef.current?.focus(),
    insertText,
    attachPaths,
    dropFiles,
  }));

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus();
  }, [autoFocus, inputRef]);
  useEffect(() => {
    if (ownerRef.current === sessionKey) writeDraft(sessionKey, { text, attachments, notes });
  }, [sessionKey, text, attachments, notes]);

  // A file dropped on this chat: images and PDFs attach, the rest go as paths.
  useEffect(() => {
    if (!sessionKey || !canAttach) return;
    const onDrop = (ev: Event) => {
      const detail = (ev as CustomEvent<{ sessionId?: string; paths?: string[] }>).detail;
      if (detail?.sessionId !== sessionKey || !detail.paths?.length) return;
      attachPaths(detail.paths);
    };
    window.addEventListener("qterm:chat-drop", onDrop);
    return () => window.removeEventListener("qterm:chat-drop", onDrop);
  }, [sessionKey, canAttach, attachPaths]);

  // ── Sending ────────────────────────────────────────────────────────────
  const trimmedText = text.trim();
  const isChromeCommand = !compact && CHROME_COMMAND.test(trimmedText);
  const isSideCommand = !!onSideChat && SIDE_CHAT_COMMAND.test(trimmedText);
  const isLocalCommand = isChromeCommand || isSideCommand || (canOrchestrate && ORCHESTRATE_COMMAND.test(trimmedText));
  const canSend = !disabled && (!!trimmedText || attachments.length > 0);
  const queuedList = queued ?? [];
  const holdsNothing = !text && attachments.length === 0 && notes.length === 0 && queuedList.length === 0 && !dictating;
  useEffect(() => onEmptyChange?.(holdsNothing), [onEmptyChange, holdsNothing]);

  const empty = () => {
    setText("");
    setNotes([]);
    setAttachments([]);
    setRecallIdx(-1);
    savedDraftRef.current = "";
  };

  // While the agent works, a message joins its turn where it can take it
  // (it reads it after the step it is on); `queue` holds it for after.
  const send = ({ queue = false }: { queue?: boolean } = {}) => {
    if (!canSend) return;
    if (!compact && CHROME_COMMAND.test(trimmedText)) {
      setText("");
      setRecallIdx(-1);
      savedDraftRef.current = "";
      inputRef.current?.focus();
      toggleChrome();
      return;
    }
    if (onSideChat) {
      const sideMatch = SIDE_CHAT_COMMAND.exec(trimmedText);
      if (sideMatch) {
        setText("");
        setRecallIdx(-1);
        savedDraftRef.current = "";
        inputRef.current?.focus();
        onSideChat(packReviewNotes((sideMatch[1] || "").trim(), notes));
        setNotes([]);
        return;
      }
    }
    const orchestrate = onOrchestrate && ORCHESTRATE_COMMAND.exec(trimmedText);
    if (orchestrate) {
      setText("");
      setRecallIdx(-1);
      savedDraftRef.current = "";
      onOrchestrate(packReviewNotes((orchestrate[1] || "").trim(), notes));
      setNotes([]);
      return;
    }
    if (busy && !canQueue) return;
    // An attachment needs words with it; without any, say what it is.
    const words = text.trim() || (attachments.length === 1 ? "See the attachment." : "See the attachments.");
    const body = packReviewNotes(words, notes);
    const images = toImages(attachments);
    const kept = { text, notes, attachments };
    // Clear right away and keep the box live: a first send may wait on the agent starting.
    empty();
    inputRef.current?.focus();
    Promise.resolve(onSend(body, images, { queue })).catch((err) => {
      if (!inputRef.current?.value) {
        setText(kept.text);
        setNotes(kept.notes);
        setAttachments(kept.attachments);
      }
      toast.error(errorText(err, "Could not send message"));
    });
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    send();
  };

  /** Puts a message back in the box, from the queue or the stash, before anything already typed there. */
  const putBack = useCallback(
    (message: PromptDraft) => {
      const restored = toDraft(message.text);
      setText((cur) => (cur.trim() && restored ? `${restored}\n${cur}` : restored || cur));
      add(message.attachments.map((a) => ({ ...a, id: crypto.randomUUID() })));
      setRecallIdx(-1);
      inputRef.current?.focus();
    },
    [add, inputRef, toDraft]
  );
  const takeBack = useCallback((taken: ChatTakenMessage | null) => taken && putBack(fromTaken(taken)), [putBack]);

  const stash = usePromptStash({
    inputRef,
    read: () => {
      if (!canSend) return null;
      return {
        text: packReviewNotes(inputRef.current?.value ?? text, notes),
        attachments: attachments.map(({ name, mediaType, data }) => ({ name, mediaType, data })),
      };
    },
    clear: empty,
    restore: putBack,
    projectId,
    disabled: disabled || compact,
  });

  const editQueued = useCallback(
    (id: string) => {
      if (!onTakeQueued) return;
      void onTakeQueued(id)
        .then((taken) => (taken ? takeBack(taken) : toast.info("Already sent")))
        .catch((err) => toast.error(errorText(err, "Could not edit that message")));
    },
    [onTakeQueued, takeBack]
  );
  const sendQueuedNow = useCallback((id: string) => onSendQueuedNow?.(id), [onSendQueuedNow]);
  const removeQueued = useCallback((id: string) => onRemoveQueued?.(id), [onRemoveQueued]);
  const reorderQueued = useCallback((ids: string[]) => onReorderQueued?.(ids), [onReorderQueued]);
  const groupQueued = useCallback((id: string, grouped: boolean) => onGroupQueued?.(id, grouped), [onGroupQueued]);

  const onPaste = (e: ClipboardEvent<HTMLElement>) => {
    if (!canAttach) return;
    const pasted = [...e.clipboardData.files];
    if (pasted.length === 0) return;
    // A pasted screenshot is an image on the clipboard, not text.
    e.preventDefault();
    attachFiles(pasted);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (menu.handleKey(e) || stash.handleKey(e)) return;
    const keyState = { busy, canSend, queuedCount: queuedList.length };

    if (e.key === "Escape") {
      const action = escapeAction(keyState);
      if (action === "none") return;
      e.preventDefault();
      if (action === "retract" && onRetract) {
        // Sent a moment too soon: it comes back to be reworded.
        void onRetract()
          .then(takeBack)
          .catch((err) => toast.error(errorText(err, "Could not stop the agent")));
      } else onInterrupt?.();
      return;
    }

    if (userHistory.length > 0 && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey) {
      const { selectionStart = 0, selectionEnd = 0 } = inputRef.current ?? {};
      const step = recallAction({ key: e.key, text, selectionStart, selectionEnd, recalling: recallIdx >= 0 });
      if (step === "older" && recallIdx !== 0) {
        e.preventDefault();
        if (recallIdx < 0) savedDraftRef.current = text;
        const at = recallIdx < 0 ? userHistory.length - 1 : recallIdx - 1;
        setRecallIdx(at);
        setText(toDraft(userHistory[at] ?? ""));
        return;
      }
      if (step === "newer") {
        e.preventDefault();
        const at = recallIdx + 1 < userHistory.length ? recallIdx + 1 : -1;
        setRecallIdx(at);
        setText(at < 0 ? savedDraftRef.current : toDraft(userHistory[at]));
        return;
      }
    }

    if (e.key === "Tab") {
      const action = tabAction({ ...keyState, suggestion: !!suggestion && !text, shift: e.shiftKey });
      // Tab in an empty box takes the agent's suggestion for what to say next.
      if (action === "suggest" && suggestion) {
        e.preventDefault();
        setText(suggestion);
        return;
      }
      // Tab while the agent works: after its turn, not into it.
      if (action === "queue" && canQueue) {
        e.preventDefault();
        send({ queue: true });
        return;
      }
    }

    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      const action = enterAction(keyState);
      if ((e.metaKey || e.ctrlKey) && !canSend && onSendRecommended) {
        if (!e.repeat) onSendRecommended();
      } else if (action === "send") send();
      // One press, one message: a held key would empty the queue unread.
      else if (action === "send-queued" && !e.repeat && onSendQueuedNow) onSendQueuedNow(queuedList[0].id);
    }
  };

  // ── Toolbar ────────────────────────────────────────────────────────────
  const pickAgent = useCallback(
    (next: AgentPick, part: PickedPart) => {
      if (part === "agent") onPickAgent?.(next);
      else if (part === "effort") onEffort?.(next.effort ?? "");
      else onModel?.(next.model ?? "");
    },
    [onPickAgent, onEffort, onModel]
  );
  const picked = useMemo<AgentPick | null>(
    () => (adapterId && adapterId !== "plain" ? { adapterId, model, effort } : null),
    [adapterId, model, effort]
  );

  const agentModes = agents.find((a) => a.id === adapterId)?.permissionModes;
  const currentModel = models.find((m) => m.id === model);

  const showStop = busy && !!onInterrupt && !canSend;
  const sendDisabled = !canSend || (busy && !canQueue && !isLocalCommand);

  const placeholderText =
    placeholder ||
    (disabled
      ? "This session is managed"
      : waiting
        ? "Answer the request above, or send a message"
        : busy && steers && canQueue
          ? "Steer the agent: Tab to queue"
          : suggestion && !busy
          ? `Tab to use: ${suggestion}`
          : projectId
            ? "Ask anything: / commands, @ files, sessions and agents, # pull requests"
            : commands.length > 0
              ? "Ask anything: / commands, @ sessions and agents"
              : "Ask anything");

  const box = (
    <div
      data-chat="composer"
      {...TAKES_FILES}
      data-composer=""
      className={cn(
        "relative flex cursor-text flex-col border border-border/70 bg-composer transition-colors focus-within:border-border",
        compact ? "gap-1 rounded-xl px-3 py-1.5" : "gap-2 rounded-2xl px-4 pb-2.5 pt-3.5",
        dictating && !glow && "border-status-waiting"
      )}
      onClick={() => inputRef.current?.focus()}
    >
      <ComposerAttachments attachments={attachments} onRemove={remove} />
      {dictating ? <ComposerDictationView before={text} /> : null}
      {/* Hidden, not unmounted, while dictating: it keeps the focus and is
          where the words are typed when listening ends. */}
      <div className={cn("flex", dictating && "sr-only")}>
        <PromptInput
          {...menu.inputProps}
          ref={inputRef}
          value={text}
          onChange={(next, field) => {
            setText(next);
            menu.track(field);
            // Editing a recalled message makes it the message being written.
            setRecallIdx(-1);
          }}
          onSelect={menu.track}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          disabled={disabled}
          rows={compact ? 1 : 2}
          ariaLabel="Message the agent"
          placeholder={placeholderText}
          // About ten lines; past that it scrolls.
          className={cn("max-h-56 text-read leading-relaxed text-foreground", disabled && "opacity-60")}
        />
      </div>

      {/* Clicks on the controls shouldn't pull focus into the text. */}
      <div className="@container flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
        {canAttach ? (
          <WithTooltip label="Attach images or files" side="top">
            <button
              type="button"
              disabled={disabled}
              aria-label="Attach images or files"
              onClick={pick}
              className={cn(ICON_BUTTON_CLASS, "-ml-1")}
            >
              <Plus className="size-4" />
            </button>
          </WithTooltip>
        ) : null}

        {stash.button}

        {toolbarActions}

        {!compact && !modeLocked && onPermissionMode ? (
          <ComposerModePicker
            mode={permissionMode}
            agentModes={agentModes}
            model={currentModel}
            disabled={disabled}
            nextTurnOnly={busy && midTurn?.permissionMode === false}
            onChange={onPermissionMode}
          />
        ) : null}

        <div className="flex-1" />

        {!compact && sessionKey ? (
          <ChatContextMeter
            sessionId={sessionKey}
            used={contextUsed}
            max={contextMax}
            locked={modeLocked || disabled}
            busy={busy || queuedList.length > 0 || backgroundWork}
          />
        ) : null}

        {!compact && onModel && agents.length > 0 ? (
          <AgentModelPicker
            control={modelPicker.control}
            agents={agents}
            value={picked}
            emptyLabel="Select agent"
            models={models}
            disabled={disabled}
            onChange={pickAgent}
            switchBlocked={busy ? "Stop the agent to switch to another" : undefined}
            boosts={boosts}
            onBoosts={onBoosts}
            note={
              busy && (midTurn?.model === false || midTurn?.effort === false) ? "Applies to next turn" : undefined
            }
          />
        ) : null}

        {!compact && onToggleSide ? (
          <WithTooltip label={sideOpen ? "Close side chat" : "Open side chat"} side="top">
            <button
              type="button"
              aria-pressed={sideOpen}
              aria-label={sideOpen ? "Close side chat" : "Open side chat"}
              onClick={onToggleSide}
              className={cn(ICON_BUTTON_CLASS, sideOpen && "bg-accent/70 text-foreground")}
            >
              <MessagesSquare className="size-3.5" />
            </button>
          </WithTooltip>
        ) : null}

        <DictateButton inputRef={elementRef} disabled={disabled} className="ml-1" />

        {/* Mid-turn with nothing typed, the button stops the agent; once
            there is something to send it sends (into the turn, or queued). */}
        {showStop ? (
          <WithTooltip label="Stop (Esc)" side="top">
            <button
              type="button"
              aria-label="Stop the agent"
              onClick={onInterrupt}
              className="ml-1 flex size-8 shrink-0 items-center justify-center rounded-full bg-foreground text-background transition-opacity hover:opacity-85"
            >
              <Square className="size-3 fill-current" />
            </button>
          </WithTooltip>
        ) : (
          <WithTooltip
            label={busy && canQueue ? (steers ? "Steer (Enter) · Queue (Tab)" : "Queue (Enter)") : "Send (Enter)"}
            side="top"
          >
            <button
              type="submit"
              aria-label="Send message"
              disabled={sendDisabled}
              className="ml-1 flex size-8 shrink-0 items-center justify-center rounded-full bg-foreground text-background transition-opacity hover:opacity-85 disabled:opacity-30"
            >
              <ArrowUp className="size-4" />
            </button>
          </WithTooltip>
        )}
      </div>
    </div>
  );

  return (
    <form onSubmit={onSubmit} className="relative">
      {menu.popup}

      {canQueue ? (
        <ComposerQueue
          queued={queuedList}
          cwd={projectRoot}
          names={queuedNames}
          onReorder={onReorderQueued ? reorderQueued : undefined}
          onGroup={onGroupQueued ? groupQueued : undefined}
          onSendNow={sendQueuedNow}
          onEdit={editQueued}
          onRemove={removeQueued}
        />
      ) : null}

      {doodle ? <Doodle place={doodle === "over" && queuedList.length > 0 ? "strip" : doodle} /> : null}

      {glow ? (
        <ComposerGlow busy={busy} waiting={waiting} dictating={dictating} radius={BOX_RADIUS}>
          {box}
        </ComposerGlow>
      ) : (
        box
      )}
    </form>
  );
}
