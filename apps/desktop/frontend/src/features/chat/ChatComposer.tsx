import {
  useCallback,
  useDeferredValue,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from "react";
import { ArrowUp, MessagesSquare, Mic, Plus, RotateCcw, Square } from "lucide-react";
import { toast } from "sonner";
import { WithTooltip } from "@/components/ui/tooltip";
import { browserProjectOf, toggleBrowserPanel } from "@/features/browser";
import {
  DictationView,
  toggleDictation,
  useDictation,
  useInlineDictation,
} from "@/features/dictation";
import { cn } from "@/lib/utils";
import { uiStore, useUI } from "@/store/ui";
import { ChatContextMeter } from "./ChatContextMeter";
import { ChatInvocationChip } from "./ChatInvocationChip";
import { parseChatInvocations, removeInvocationFromDraft } from "./invocations";
import { ChatModelPicker } from "./ChatModelPicker";
import { ComposerAttachments } from "./composer/ComposerAttachments";
import { ComposerEffortPicker } from "./composer/ComposerEffortPicker";
import { ComposerGlow } from "./composer/ComposerGlow";
import { ComposerMenu, type ComposerMenuItem } from "./composer/ComposerMenu";
import { ComposerModePicker } from "./composer/ComposerModePicker";
import { ComposerQueue } from "./composer/ComposerQueue";
import { appendText, type ComposerAttachment } from "./composer/attachments";
import { readDraft, writeDraft } from "./composer/composerDrafts";
import { enterAction, escapeAction, tabAction } from "./composer/composerKeys";
import {
  baseName,
  mentionToken,
  rankCommands,
  rankPaths,
  replaceToken,
  slashToken,
  wrapIndex,
} from "./composer/menuMatch";
import { useComposerAttachments } from "./composer/useComposerAttachments";
import { useMcpServers } from "./composer/useMcpServers";
import { useProjectFiles } from "./composer/useProjectFiles";
import type {
  ChatCommand,
  ChatImage,
  ChatMidTurnChanges,
  ChatModeOption,
  ChatModelOption,
  ChatProviderModels,
  ChatQueuedMessage,
  ChatTakenMessage,
} from "./types";

/** About ten lines of text; past that the box scrolls. */
const MAX_TEXTAREA_HEIGHT = 224;
/** The box's rounding (rounded-2xl), for the glow to follow. */
const BOX_RADIUS = 16;

const PICKER_TRIGGER_CLASS =
  "inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-[12.5px] text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50";
const ICON_BUTTON_CLASS =
  "flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground disabled:opacity-40";

const NO_COMMANDS: ChatCommand[] = [];
const NO_HISTORY: string[] = [];
const SIDE_CHAT_COMMAND = /^\/btw(?:\s+([\s\S]*))?$/i;
/** Commands the app runs itself, not the agent's skills. */
const APP_COMMANDS = new Set(["btw", "chrome"]);
/** MCP servers offered after "/" or "@", at most. */
const MAX_MCP_MATCHES = 12;
const CHROME_COMMAND = /^\/chrome(?:\s+([\s\S]*))?$/i;

export type ChatComposerHandle = {
  setText: (next: string) => void;
  focus: () => void;
  insertText: (inserted: string) => void;
  attachPaths: (paths: string[]) => void;
  dropFiles: (files: File[]) => void;
};

const toImages = (attachments: ComposerAttachment[]): ChatImage[] =>
  attachments.map(({ mediaType, data }) => ({ mediaType, data }));

const fromTaken = (taken: ChatTakenMessage): ComposerAttachment[] =>
  (taken.images || []).map((img, i) => ({
    id: crypto.randomUUID(),
    name: img.mediaType === "application/pdf" ? `document-${i + 1}.pdf` : "image",
    mediaType: img.mediaType,
    data: img.data,
  }));

const errorText = (err: unknown, fallback: string) =>
  String((err as { message?: string })?.message || err || fallback);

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
  canRetry?: boolean;
  suggestion?: string;
  activity?: string;
  commands?: ChatCommand[];
  userHistory?: string[];
  permissionMode?: string;
  model?: string;
  effort?: string;
  modes?: ChatModeOption[];
  models?: ChatModelOption[];
  providers?: ChatProviderModels[];
  contextUsed?: number;
  contextMax?: number;
  /** Messages waiting for the turn to end. Given: sending while busy queues. */
  queued?: ChatQueuedMessage[];
  /** A message sent mid-turn joins that turn; Tab queues it instead. */
  steers?: boolean;
  /** Which settings the agent applies mid-turn; the rest apply next turn. */
  midTurnChanges?: ChatMidTurnChanges;
  /** Images and PDFs can go with a message. */
  attachments?: boolean;
  /** Glow while the agent works and while dictating. */
  glow?: boolean;
  sideOpen?: boolean;
  compact?: boolean;
  autoFocus?: boolean;
  placeholder?: string;
  /** Buttons app extensions add, after the attach button. */
  toolbarActions?: ReactNode;
  composerRef?: Ref<ChatComposerHandle>;
  onPermissionMode?: (mode: string) => void;
  onModel?: (model: string) => void;
  onEffort?: (effort: string) => void;
  /** True when the session already has messages (provider switches go through handoff). */
  hasConversation?: boolean;
  onSwitchProvider?: (adapterId: string, modelId: string) => void;
  onToggleSide?: () => void;
  /** Ask a side question (/btw) — works even while the main agent is busy. */
  onSideChat?: (question: string) => void;
  /** queue: hold it for after the turn rather than steering it in. */
  onSend: (text: string, images: ChatImage[], opts?: { queue?: boolean }) => unknown;
  onInterrupt?: () => void;
  onRetry?: () => void;
  onSendQueuedNow?: (id: string) => void;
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
  canRetry,
  suggestion,
  commands = NO_COMMANDS,
  userHistory = NO_HISTORY,
  permissionMode,
  model,
  effort,
  modes,
  models = [],
  providers = [],
  contextUsed,
  contextMax,
  queued,
  steers = false,
  midTurnChanges,
  attachments: canAttach = false,
  glow = false,
  sideOpen,
  compact = false,
  autoFocus = false,
  placeholder,
  toolbarActions,
  composerRef,
  onPermissionMode,
  onModel,
  onEffort,
  hasConversation,
  onSwitchProvider,
  onToggleSide,
  onSideChat,
  onSend,
  onInterrupt,
  onRetry,
  onSendQueuedNow,
  onRemoveQueued,
  onTakeQueued,
  onRetract,
}: ChatComposerProps) {
  const [text, setText] = useState(() => readDraft(sessionKey).text);
  const [caret, setCaret] = useState(0);
  const [highlight, setHighlight] = useState(0);
  // Escape hides the menu for the text as it stands; typing brings it back.
  const [dismissedFor, setDismissedFor] = useState<string | null>(null);
  const [recallIdx, setRecallIdx] = useState(-1);
  const savedDraftRef = useRef("");
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const keyboardMoveRef = useRef(false);
  const dictating = useInlineDictation(areaRef);
  const dictation = useDictation();
  const busy = working || waiting;
  const canQueue = queued !== undefined;
  // Mode, model and effort stay changeable mid-turn for the next prompt;
  // where the agent can't apply one to the turn under way, its picker says so.
  const modeNextTurn = busy && midTurnChanges?.permissionMode === false;
  const modelNextTurn = busy && midTurnChanges?.model === false;
  const effortNextTurn = busy && midTurnChanges?.effort === false;

  const projectRoot = useUI((s) => (projectId ? s.projects.find((p) => p.id === projectId)?.path || "" : ""));

  const insertText = useCallback((inserted: string) => {
    setText((cur) => appendText(cur, inserted));
    areaRef.current?.focus();
  }, []);

  const { attachments, setAttachments, remove, attachFiles, attachPaths, pick } = useComposerAttachments({
    initial: readDraft(sessionKey).attachments,
    projectRoot,
    insertText,
  });

  // Another session's composer: swap to its draft.
  const ownerRef = useRef(sessionKey);
  useEffect(() => {
    if (ownerRef.current === sessionKey) return;
    ownerRef.current = sessionKey;
    const draft = readDraft(sessionKey);
    setText(draft.text);
    setAttachments(draft.attachments);
    setHighlight(0);
    setDismissedFor(null);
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
      setText(next);
      setCaret(next.length);
      setRecallIdx(-1);
    },
    focus: () => areaRef.current?.focus(),
    insertText,
    attachPaths,
    dropFiles,
  }));

  useEffect(() => {
    if (autoFocus) areaRef.current?.focus();
  }, [autoFocus]);
  useEffect(() => {
    if (ownerRef.current === sessionKey) writeDraft(sessionKey, { text, attachments });
  }, [sessionKey, text, attachments]);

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

  // The box grows with what is in it, up to a limit, then scrolls.
  useLayoutEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(MAX_TEXTAREA_HEIGHT, Math.max(compact ? 24 : 48, el.scrollHeight))}px`;
  }, [text, compact]);

  // Combine app-owned slash commands (/btw, /chrome) with the agent's own commands.
  const allCommands = useMemo(() => {
    if (compact) return commands;
    const builtIns: ChatCommand[] = [];
    if (onSideChat) {
      builtIns.push({
        name: "btw",
        description: "Ask a side question without interrupting",
      });
    }
    builtIns.push({
      name: "chrome",
      description: "Toggle the built-in browser panel",
    });
    const builtInNames = new Set(builtIns.map((c) => c.name));
    return [
      ...builtIns,
      ...commands.filter((c) => !builtInNames.has(c.name.replace(/^\//, "").toLowerCase())),
    ];
  }, [compact, onSideChat, commands]);

  // ── The menu: "/" commands and "@" files ──────────────────────────────
  const typedCommand = allCommands.length ? slashToken(text, caret) : undefined;
  const typedFile = typedCommand === undefined && projectId ? mentionToken(text, caret) : undefined;
  const files = useProjectFiles(projectId, typedFile !== undefined);
  const fileQuery = useDeferredValue(typedFile);

  // The agent's MCP servers, read once the user reaches for one.
  const deferredText = useDeferredValue(text);
  const mcpServers = useMcpServers(
    adapterId,
    projectRoot,
    !compact && (typedCommand !== undefined || typedFile !== undefined || deferredText.includes("@"))
  );
  const mcpServerNames = useMemo(() => new Set(mcpServers.map((s) => s.name)), [mcpServers]);
  // Skills and MCP servers in the draft, shown as chips above it.
  const draftInvocations = useMemo(
    () => (compact ? [] : parseChatInvocations(deferredText, { commands: allCommands, mcpServers: mcpServerNames })),
    [compact, deferredText, allCommands, mcpServerNames]
  );

  const menu = useMemo((): { label: string; items: (ComposerMenuItem & { insert: string })[] } => {
    // Servers matching what was typed after "/" or "@" (an "mcp:" prefix lists them all).
    const mcpItems = (query: string, sigil: string, limit: number) => {
      const q = query.toLowerCase();
      const wantsMcp = q.startsWith("mcp");
      const needle = q.startsWith("mcp:") ? q.slice(4) : q;
      return mcpServers
        .filter((s) => wantsMcp || s.name.toLowerCase().includes(needle))
        .slice(0, wantsMcp ? MAX_MCP_MATCHES : limit)
        .map((server) => ({
          key: `${sigil}mcp:${server.name}`,
          label: `${sigil}mcp:${server.name}`,
          kind: "mcp" as const,
          detail: server.description || "MCP server",
          insert: `${sigil}mcp:${server.name} `,
        }));
    };
    if (typedCommand !== undefined) {
      const commandItems = rankCommands(typedCommand, allCommands).map((cmd) => {
        const name = cmd.name.replace(/^\//, "");
        return {
          key: name,
          label: `/${name}`,
          kind: APP_COMMANDS.has(name.toLowerCase()) ? undefined : ("skill" as const),
          hint: cmd.argumentHint || undefined,
          detail: cmd.description,
          insert: `/${name} `,
        };
      });
      const servers = typedCommand ? mcpItems(typedCommand, "/", MAX_MCP_MATCHES) : [];
      return {
        label: "Commands",
        items: typedCommand.toLowerCase().startsWith("mcp")
          ? [...servers, ...commandItems]
          : [...commandItems, ...servers],
      };
    }
    if (fileQuery !== undefined && typedFile !== undefined) {
      const servers = mcpItems(fileQuery, "@", 5);
      const fileItems = fileQuery.toLowerCase().startsWith("mcp:")
        ? []
        : rankPaths(fileQuery, files).map((path) => ({
            key: path,
            label: baseName(path),
            detail: path,
            insert: `@${path} `,
          }));
      return { label: "Files", items: [...servers, ...fileItems] };
    }
    return { label: "", items: [] };
  }, [typedCommand, typedFile, fileQuery, allCommands, files, mcpServers]);

  const menuOpen = menu.items.length > 0 && dismissedFor !== text;
  const active = Math.min(highlight, Math.max(0, menu.items.length - 1));

  const pickMenu = (index: number) => {
    const item = menu.items[index];
    const token = typedCommand ?? typedFile;
    if (!item || token === undefined) return;
    const next = replaceToken(text, caret, token, item.insert);
    setText(next.text);
    setCaret(next.caret);
    setHighlight(0);
    setRecallIdx(-1);
    // Once React has the new text in the box, put the caret after the pick.
    requestAnimationFrame(() => {
      areaRef.current?.focus();
      areaRef.current?.setSelectionRange(next.caret, next.caret);
    });
  };

  // ── Sending ────────────────────────────────────────────────────────────
  const trimmedText = text.trim();
  const isChromeCommand = !compact && CHROME_COMMAND.test(trimmedText);
  const isSideCommand = !!onSideChat && SIDE_CHAT_COMMAND.test(trimmedText);
  const isLocalCommand = isChromeCommand || isSideCommand;
  const canSend = !disabled && (!!trimmedText || attachments.length > 0);
  const queuedList = queued ?? [];

  // While the agent works, a message joins its turn where it can take it
  // (it reads it after the step it is on); `queue` holds it for after.
  const send = ({ queue = false }: { queue?: boolean } = {}) => {
    if (!canSend) return;
    if (!compact && CHROME_COMMAND.test(trimmedText)) {
      setText("");
      setRecallIdx(-1);
      savedDraftRef.current = "";
      areaRef.current?.focus();
      const targetProjectId = projectId || browserProjectOf(uiStore.get());
      const wasOpen = uiStore.get().browserPanel?.projectId === targetProjectId;
      toggleBrowserPanel(targetProjectId);
      toast.info(wasOpen ? "Browser closed" : "Browser opened");
      return;
    }
    if (onSideChat) {
      const sideMatch = SIDE_CHAT_COMMAND.exec(trimmedText);
      if (sideMatch) {
        setText("");
        setRecallIdx(-1);
        savedDraftRef.current = "";
        areaRef.current?.focus();
        onSideChat((sideMatch[1] || "").trim());
        return;
      }
    }
    if (busy && !canQueue) return;
    // An attachment needs words with it; without any, say what it is.
    const body =
      text.trim() || (attachments.length === 1 ? "See the attachment." : "See the attachments.");
    const images = toImages(attachments);
    const keptText = text;
    const keptAttachments = attachments;
    // Clear right away and keep the box live: a first send may wait on the agent starting.
    setText("");
    setAttachments([]);
    setRecallIdx(-1);
    savedDraftRef.current = "";
    areaRef.current?.focus();
    Promise.resolve(onSend(body, images, { queue })).catch((err) => {
      if (!areaRef.current?.value) {
        setText(keptText);
        setAttachments(keptAttachments);
      }
      toast.error(errorText(err, "Could not send message"));
    });
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    send();
  };

  const takeBack = useCallback(
    (taken: ChatTakenMessage | null) => {
      if (!taken) return;
      // Anything already typed stays, after the message taken back.
      setText((cur) => (cur.trim() ? `${taken.text}\n${cur}` : taken.text));
      setAttachments((cur) => [...cur, ...fromTaken(taken)]);
      setRecallIdx(-1);
      areaRef.current?.focus();
    },
    [setAttachments]
  );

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

  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    if (!canAttach) return;
    const pasted = [...e.clipboardData.files];
    if (pasted.length === 0) return;
    // A pasted screenshot is an image on the clipboard, not text.
    e.preventDefault();
    attachFiles(pasted);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;
    const keyState = { menuOpen, busy, canSend, queuedCount: queuedList.length };

    if (menuOpen && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      keyboardMoveRef.current = true;
      setHighlight(wrapIndex(active, e.key === "ArrowDown" ? 1 : -1, menu.items.length));
      return;
    }
    if (menuOpen && e.key === "Tab") {
      e.preventDefault();
      pickMenu(active);
      return;
    }

    if (e.key === "Escape") {
      const action = escapeAction(keyState);
      if (action === "none") return;
      e.preventDefault();
      if (action === "dismiss-menu") setDismissedFor(text);
      else if (action === "retract" && onRetract) {
        // Sent a moment too soon: it comes back to be reworded.
        void onRetract()
          .then(takeBack)
          .catch((err) => toast.error(errorText(err, "Could not stop the agent")));
      } else onInterrupt?.();
      return;
    }

    // Up on the first line, Down on the last: move through earlier messages.
    if (
      !e.metaKey &&
      !e.ctrlKey &&
      !e.altKey &&
      !e.shiftKey &&
      userHistory.length > 0 &&
      (e.key === "ArrowUp" || e.key === "ArrowDown")
    ) {
      const el = e.currentTarget;
      const atStart = el.selectionStart === 0 && el.selectionEnd === 0;
      const atEnd = el.selectionStart === text.length && el.selectionEnd === text.length;
      if (e.key === "ArrowUp" && (atStart || recallIdx >= 0) && !text.includes("\n")) {
        const nextIdx = recallIdx < 0 ? userHistory.length - 1 : Math.max(0, recallIdx - 1);
        if (recallIdx < 0) savedDraftRef.current = text;
        if (nextIdx !== recallIdx) {
          e.preventDefault();
          setRecallIdx(nextIdx);
          setText(userHistory[nextIdx] || "");
          return;
        }
      } else if (e.key === "ArrowDown" && recallIdx >= 0 && atEnd) {
        e.preventDefault();
        if (recallIdx + 1 >= userHistory.length) {
          setRecallIdx(-1);
          setText(savedDraftRef.current);
        } else {
          setRecallIdx(recallIdx + 1);
          setText(userHistory[recallIdx + 1] || "");
        }
        return;
      }
    }

    if (e.key === "Tab") {
      const action = tabAction({ ...keyState, suggestion: !!suggestion && !text, shift: e.shiftKey });
      // Tab in an empty box takes the agent's suggestion for what to say next.
      if (action === "suggest" && suggestion) {
        e.preventDefault();
        setText(suggestion);
        setCaret(suggestion.length);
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
      if (action === "pick") pickMenu(active);
      else if (action === "send") send();
      // One press, one message: a held key would empty the queue unread.
      else if (action === "send-queued" && !e.repeat && onSendQueuedNow) onSendQueuedNow(queuedList[0].id);
    }
  };

  // ── Toolbar ────────────────────────────────────────────────────────────
  const activeModel = useMemo(() => {
    if (!models.length) return undefined;
    return model ? models.find((m) => m.id === model) : models[0];
  }, [models, model]);
  const efforts = activeModel?.efforts || [];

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
            ? "Ask anything: / for commands, @ for files"
            : commands.length > 0
              ? "Ask anything: / for commands"
              : "Ask anything");

  const box = (
    <div
      className={cn(
        "relative flex cursor-text flex-col border border-border/70 bg-composer transition-colors focus-within:border-border",
        compact ? "gap-1 rounded-xl px-3 py-1.5" : "gap-2 rounded-2xl px-4 pb-2.5 pt-3.5",
        dictating && !glow && "border-[color:var(--color-status-waiting)]"
      )}
      onClick={() => areaRef.current?.focus()}
    >
      {draftInvocations.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
          {draftInvocations.map((inv) => (
            <ChatInvocationChip
              key={`${inv.kind}:${inv.start}:${inv.raw}`}
              kind={inv.kind}
              label={inv.label}
              onRemove={() => {
                // Chips are read from the deferred draft: only act on the text still there.
                if (text.slice(inv.start, inv.end) !== inv.raw) return;
                const next = removeInvocationFromDraft(text, inv);
                setText(next);
                setCaret(Math.min(inv.start, next.length));
                areaRef.current?.focus();
              }}
            />
          ))}
        </div>
      ) : null}
      <ComposerAttachments attachments={attachments} onRemove={remove} />
      {dictating && dictation.phase !== "idle" ? (
        <DictationView
          phase={dictation.phase}
          text={dictation.text}
          before={text}
          className="-ml-1.5 -mt-1"
        />
      ) : null}
      <textarea
        ref={areaRef}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setCaret(e.target.selectionStart);
          setHighlight(0);
          // Editing a recalled message makes it the message being written.
          setRecallIdx(-1);
        }}
        onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        disabled={disabled}
        rows={compact ? 1 : 2}
        placeholder={placeholderText}
        className={cn(
          "block w-full resize-none bg-transparent text-[13.5px] leading-relaxed text-foreground outline-none",
          "placeholder:text-muted-foreground/70",
          disabled && "opacity-60",
          dictating && "sr-only"
        )}
      />

      {/* Clicks on the controls shouldn't pull focus into the textarea. */}
      <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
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

        {toolbarActions}

        {!compact && !modeLocked && onPermissionMode ? (
          <ComposerModePicker
            mode={permissionMode}
            modes={modes}
            disabled={disabled}
            nextTurnOnly={modeNextTurn}
            onChange={onPermissionMode}
          />
        ) : null}

        <div className="flex-1" />

        {!compact && sessionKey ? (
          <ChatContextMeter sessionId={sessionKey} used={contextUsed} max={contextMax} />
        ) : null}

        {!compact && onModel ? (
          <ChatModelPicker
            adapterId={adapterId}
            models={models}
            providers={providers}
            currentModelId={model}
            disabled={disabled}
            allowSwitchProvider={!modeLocked}
            hasConversation={hasConversation}
            nextTurnOnly={modelNextTurn}
            disableProviderSwitch={busy}
            triggerClassName={cn(PICKER_TRIGGER_CLASS, "text-foreground")}
            onSelectModel={onModel}
            onSwitchProvider={onSwitchProvider}
          />
        ) : null}

        {!compact && efforts.length > 0 && onEffort ? (
          <ComposerEffortPicker
            effort={effort}
            efforts={efforts}
            disabled={disabled}
            nextTurnOnly={effortNextTurn}
            triggerClassName={PICKER_TRIGGER_CLASS}
            onChange={onEffort}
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

        {canRetry && onRetry && !busy ? (
          <WithTooltip label="Retry last turn" side="top">
            <button
              type="button"
              disabled={disabled}
              aria-label="Retry last turn"
              onClick={() => onRetry()}
              className={ICON_BUTTON_CLASS}
            >
              <RotateCcw className="size-3.5" />
            </button>
          </WithTooltip>
        ) : null}

        <WithTooltip label={dictating ? "Stop dictating" : "Dictate"} side="top">
          <button
            type="button"
            disabled={disabled}
            aria-label={dictating ? "Stop dictating" : "Dictate"}
            aria-pressed={dictating}
            onClick={() => void toggleDictation(areaRef.current)}
            className={cn(
              "ml-1 flex size-7 items-center justify-center rounded-md transition-colors hover:bg-accent disabled:opacity-40",
              dictating
                ? "text-[color:var(--color-status-waiting)]"
                : "text-muted-foreground hover:text-accent-foreground"
            )}
          >
            <Mic className="size-4" />
          </button>
        </WithTooltip>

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
      {menuOpen ? (
        <ComposerMenu
          label={menu.label}
          items={menu.items}
          active={active}
          keyboardMove={keyboardMoveRef}
          onHover={setHighlight}
          onPick={pickMenu}
        />
      ) : null}

      {canQueue ? (
        <ComposerQueue
          queued={queuedList}
          onSendNow={sendQueuedNow}
          onEdit={editQueued}
          onRemove={removeQueued}
        />
      ) : null}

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
