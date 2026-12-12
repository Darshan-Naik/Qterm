import {
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from "react";
import {
  ArrowUp,
  Check,
  ChevronDown,
  MessagesSquare,
  Mic,
  NotebookPen,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  Square,
} from "lucide-react";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { WithTooltip } from "@/components/ui/tooltip";
import { toggleDictation, useDictatingInto } from "@/features/dictation";
import { cn } from "@/lib/utils";
import { ChatContextMeter } from "./ChatContextMeter";
import { ChatModelPicker } from "./ChatModelPicker";
import type {
  ChatCommand,
  ChatModeOption,
  ChatModelOption,
  ChatProviderModels,
} from "./types";

/** Preserve unsent drafts per session when switching panes/sessions. */
const draftMemory = new Map<string, string>();

const MAX_TEXTAREA_HEIGHT = 220;

const SIDE_CHAT_COMMAND = /^\/btw(?:\s+([\s\S]*))?$/i;

export type ChatComposerHandle = {
  setText: (next: string) => void;
  focus: () => void;
};

type ModeLook = {
  label: string;
  hint: string;
  Icon: ComponentType<{ className?: string }>;
  tone: string;
};

const MODE_ORDER = ["ask", "accept-edits", "auto", "full-access", "plan"] as const;

const PERMISSION_LOOKS: Record<string, ModeLook> = {
  ask: {
    label: "Ask first",
    hint: "Asks before editing files or running commands",
    Icon: ShieldCheck,
    tone: "text-muted-foreground",
  },
  "accept-edits": {
    label: "Auto-edit",
    hint: "Edits files without asking; still asks before commands and background work",
    Icon: ShieldAlert,
    tone: "text-amber-500",
  },
  auto: {
    label: "Auto",
    hint: "The agent's own safety check decides each action and asks only when unsure",
    Icon: Sparkles,
    tone: "text-emerald-500",
  },
  "full-access": {
    label: "Full access",
    hint: "Never asks: edits, commands, and background work all run unprompted",
    Icon: ShieldOff,
    tone: "text-destructive",
  },
  plan: {
    label: "Plan only",
    hint: "Reads and plans; changes nothing",
    Icon: NotebookPen,
    tone: "text-primary",
  },
};

const EFFORT_LABELS: Record<string, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "Extra high",
  max: "Max",
};

function effortLabel(level: string): string {
  return EFFORT_LABELS[level] ?? (level ? level.charAt(0).toUpperCase() + level.slice(1) : "Default");
}

export function ChatComposer({
  sessionKey,
  adapterId = "",
  disabled,
  modeLocked = false,
  working,
  canRetry,
  suggestion,
  activity,
  commands = [],
  userHistory = [],
  permissionMode,
  model,
  effort,
  modes,
  models = [],
  providers = [],
  contextUsed,
  contextMax,
  sideOpen,
  compact = false,
  autoFocus = false,
  placeholder,
  extraLeft,
  composerRef,
  onPermissionMode,
  onModel,
  onEffort,
  onSwitchProvider,
  onToggleSide,
  onSideChat,
  onSend,
  onInterrupt,
  onRetry,
}: {
  sessionKey?: string;
  adapterId?: string;
  disabled?: boolean;
  modeLocked?: boolean;
  working?: boolean;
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
  sideOpen?: boolean;
  compact?: boolean;
  autoFocus?: boolean;
  placeholder?: string;
  extraLeft?: ReactNode;
  composerRef?: Ref<ChatComposerHandle>;
  onPermissionMode?: (mode: string) => void;
  onModel?: (model: string) => void;
  onEffort?: (effort: string) => void;
  onSwitchProvider?: (adapterId: string, modelId: string) => void;
  onToggleSide?: () => void;
  /** Ask a side question (/btw) — works even while the main agent is busy. */
  onSideChat?: (question: string) => void;
  onSend: (text: string) => Promise<void> | void;
  onInterrupt?: () => void;
  onRetry?: () => void;
}) {
  const [text, setText] = useState(() => (sessionKey ? draftMemory.get(sessionKey) || "" : ""));
  const [sending, setSending] = useState(false);
  const [slashIndex, setSlashIndex] = useState(0);
  // Draft the slash menu was closed on with Esc; typing reopens it.
  const [slashClosedFor, setSlashClosedFor] = useState<string | null>(null);
  const [recallIdx, setRecallIdx] = useState(-1);
  const savedDraftRef = useRef("");
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const dictating = useDictatingInto(areaRef);

  // Sync draft when switching sessions.
  useEffect(() => {
    setText(sessionKey ? draftMemory.get(sessionKey) || "" : "");
    setSlashIndex(0);
    setRecallIdx(-1);
    savedDraftRef.current = "";
  }, [sessionKey]);

  const updateText = (next: string) => {
    setText(next);
    if (sessionKey) {
      if (next) draftMemory.set(sessionKey, next);
      else draftMemory.delete(sessionKey);
    }
  };

  useImperativeHandle(composerRef, () => ({
    setText: (next: string) => {
      updateText(next);
      setRecallIdx(-1);
    },
    focus: () => areaRef.current?.focus(),
  }));

  useEffect(() => {
    if (autoFocus) areaRef.current?.focus();
  }, [autoFocus]);

  // Auto-grow textarea up to MAX_TEXTAREA_HEIGHT.
  useEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(MAX_TEXTAREA_HEIGHT, Math.max(compact ? 38 : 48, el.scrollHeight))}px`;
  }, [text, compact]);

  // Combine app-owned /btw with the agent's own slash commands.
  const allCommands = useMemo(() => {
    if (compact || !onSideChat) return commands;
    const btw: ChatCommand = {
      name: "btw",
      description: "Ask a side question without interrupting",
    };
    return [btw, ...commands.filter((c) => c.name.replace(/^\//, "").toLowerCase() !== "btw")];
  }, [compact, onSideChat, commands]);

  // Slash command completion when typing `/...` on the first token.
  const slashQuery = useMemo(() => {
    if (!allCommands.length) return null;
    const trimmed = text.trimStart();
    if (!trimmed.startsWith("/") || trimmed.includes(" ") || trimmed.includes("\n")) return null;
    return trimmed.slice(1).toLowerCase();
  }, [allCommands.length, text]);

  const matchingCommands = useMemo(() => {
    if (slashQuery === null || slashClosedFor === text) return [];
    return allCommands
      .filter(
        (c) =>
          c.name.toLowerCase().includes(slashQuery) ||
          (c.description || "").toLowerCase().includes(slashQuery)
      )
      .slice(0, 8);
  }, [allCommands, slashQuery, slashClosedFor, text]);

  useEffect(() => {
    setSlashIndex(0);
  }, [slashQuery]);

  const applySlashCommand = (cmd: ChatCommand) => {
    const prefix = cmd.name.startsWith("/") ? cmd.name : `/${cmd.name}`;
    updateText(`${prefix} `);
    setRecallIdx(-1);
    areaRef.current?.focus();
  };

  const submit = async () => {
    const next = text.trim();
    if (!next || disabled || sending) return;
    if (onSideChat) {
      const sideMatch = SIDE_CHAT_COMMAND.exec(next);
      if (sideMatch) {
        updateText("");
        setRecallIdx(-1);
        savedDraftRef.current = "";
        onSideChat((sideMatch[1] || "").trim());
        return;
      }
    }
    if (working) return;
    setSending(true);
    // Clear right away and keep the box live: a first send may wait on the agent starting.
    updateText("");
    setRecallIdx(-1);
    savedDraftRef.current = "";
    areaRef.current?.focus();
    try {
      await onSend(next);
    } catch (err) {
      if (!areaRef.current?.value) updateText(next);
      toast.error(String((err as { message?: string })?.message || err || "Could not send message"));
    } finally {
      setSending(false);
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submit();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;

    if (matchingCommands.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSlashIndex((i) => (i + 1) % matchingCommands.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setSlashIndex((i) => (i - 1 + matchingCommands.length) % matchingCommands.length);
        return;
      }
      if (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey)) {
        e.preventDefault();
        const picked = matchingCommands[slashIndex] || matchingCommands[0];
        if (picked) applySlashCommand(picked);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setSlashClosedFor(text);
        return;
      }
    }

    // Message recall with Up/Down when at start/end of a single-line or recalled draft.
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
          updateText(userHistory[nextIdx] || "");
          return;
        }
      } else if (e.key === "ArrowDown" && recallIdx >= 0 && atEnd) {
        e.preventDefault();
        if (recallIdx + 1 >= userHistory.length) {
          setRecallIdx(-1);
          updateText(savedDraftRef.current);
        } else {
          const nextIdx = recallIdx + 1;
          setRecallIdx(nextIdx);
          updateText(userHistory[nextIdx] || "");
        }
        return;
      }
    }

    if (e.key === "Tab" && suggestion && !text) {
      e.preventDefault();
      updateText(suggestion);
      return;
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void submit();
      return;
    }
    if (e.key === "Escape" && working && onInterrupt) {
      e.preventDefault();
      onInterrupt();
    }
  };

  const modeKey = permissionMode || "ask";
  const orderedModes = useMemo(() => {
    const byId = new Map((modes || []).map((m) => [m.id, m]));
    return MODE_ORDER.map((id) => {
      const look = PERMISSION_LOOKS[id];
      const server = byId.get(id);
      return {
        id,
        label: server?.label || look.label,
        hint: server?.hint || look.hint,
        Icon: look.Icon,
        tone: look.tone,
      };
    });
  }, [modes]);

  const activeMode = orderedModes.find((m) => m.id === modeKey) || orderedModes[0];
  const activeModel = useMemo(() => {
    if (!models.length) return undefined;
    if (model) return models.find((m) => m.id === model);
    return models[0];
  }, [models, model]);
  const efforts = activeModel?.efforts || [];

  const isSideCommand = !!onSideChat && SIDE_CHAT_COMMAND.test(text.trim());
  const showStop = !!working && !!onInterrupt && !text.trim();
  const canSend = !disabled && !sending && !!text.trim() && (!working || isSideCommand);

  return (
    <form onSubmit={onSubmit} className="relative">
      {matchingCommands.length > 0 ? (
        <div
          role="listbox"
          aria-label="Slash commands"
          className="absolute inset-x-0 bottom-full z-30 mb-2 max-h-60 overflow-y-auto rounded-xl border border-border/70 bg-popover p-1 shadow-lg"
        >
          {matchingCommands.map((cmd, idx) => (
            <button
              key={cmd.name}
              type="button"
              role="option"
              aria-selected={idx === slashIndex}
              onMouseDown={(e) => {
                e.preventDefault();
                applySlashCommand(cmd);
              }}
              className={cn(
                "flex w-full items-baseline gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12.5px]",
                idx === slashIndex ? "bg-accent text-foreground" : "text-muted-foreground hover:bg-accent/50"
              )}
            >
              <span className="shrink-0 font-mono font-medium text-foreground">
                {cmd.name.startsWith("/") ? cmd.name : `/${cmd.name}`}
              </span>
              {cmd.argumentHint ? (
                <span className="shrink-0 font-mono text-[11px] text-muted-foreground/80">
                  {cmd.argumentHint}
                </span>
              ) : null}
              {cmd.description ? (
                <span className="min-w-0 flex-1 truncate text-[11.5px] text-muted-foreground">
                  {cmd.description}
                </span>
              ) : null}
            </button>
          ))}
        </div>
      ) : null}

      {suggestion && !text && !working ? (
        <button
          type="button"
          className="mb-2 flex max-w-full items-center gap-1.5 truncate rounded-lg border border-border/60 bg-card/70 px-2.5 py-1 text-left text-[12px] text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
          onClick={() => updateText(suggestion)}
        >
          <span className="truncate">{suggestion}</span>
          <kbd className="shrink-0 rounded border border-border/70 bg-background/60 px-1 py-px font-mono text-[9.5px]">
            Tab
          </kbd>
        </button>
      ) : null}

      <div
        className={cn(
          "border border-border/70 bg-rail transition-colors focus-within:border-border",
          compact ? "rounded-xl px-3 pb-2 pt-2.5" : "rounded-2xl px-4 pb-2.5 pt-3",
          dictating && "border-amber-500/60"
        )}
        onClick={() => areaRef.current?.focus()}
      >
        <textarea
          ref={areaRef}
          value={text}
          onChange={(e) => {
            updateText(e.target.value);
            setRecallIdx(-1);
          }}
          onKeyDown={onKeyDown}
          disabled={disabled}
          rows={compact ? 1 : 2}
          placeholder={
            placeholder ||
            (disabled
              ? "This session is managed"
              : working
                ? `${(activity || "working").replaceAll("_", " ")}…`
                : commands.length > 0
                  ? "Ask anything (/ for commands)"
                  : "Ask anything…")
          }
          className={cn(
            "block w-full resize-none bg-transparent text-[13.5px] leading-relaxed text-foreground outline-none",
            "placeholder:text-muted-foreground/65",
            disabled && "opacity-60"
          )}
        />

        <div
          className="mt-1.5 flex items-center gap-1"
          onClick={(e) => e.stopPropagation()}
        >
          {extraLeft}

          {!compact && !modeLocked && onPermissionMode ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                disabled={disabled}
                aria-label="How much the agent may do without asking"
                title={activeMode.hint}
                className={cn(
                  "inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[12.5px] font-medium transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50",
                  activeMode.tone
                )}
              >
                <activeMode.Icon className="size-3.5 shrink-0" />
                <span className="max-w-[7.5rem] truncate">{activeMode.label}</span>
                <ChevronDown className="size-3 shrink-0 opacity-65" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" side="top" className="w-76">
                {orderedModes.map((option) => (
                  <DropdownMenuItem
                    key={option.id}
                    onClick={() => onPermissionMode(option.id)}
                    className={cn("items-start py-1.5", option.id === modeKey && "bg-accent/55")}
                  >
                    <option.Icon className={cn("mt-0.5 size-3.5 shrink-0", option.tone)} />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="text-[12px] font-medium text-foreground">{option.label}</span>
                      <span className="text-[11px] leading-snug text-muted-foreground">
                        {option.hint}
                      </span>
                    </span>
                    {option.id === modeKey ? (
                      <Check className="mt-0.5 size-3.5 shrink-0 text-primary" />
                    ) : null}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}

          <div className="flex-1" />

          {!compact ? <ChatContextMeter used={contextUsed} max={contextMax} /> : null}

          {!compact && onModel ? (
            <ChatModelPicker
              adapterId={adapterId}
              models={models}
              providers={providers}
              currentModelId={model}
              disabled={disabled}
              allowSwitchProvider={!modeLocked}
              onSelectModel={onModel}
              onSwitchProvider={onSwitchProvider}
            />
          ) : null}

          {!compact && efforts.length > 0 && onEffort ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                disabled={disabled}
                aria-label="Reasoning effort"
                title="Reasoning effort"
                className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-[12px] text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
              >
                <span className="truncate">{effort ? effortLabel(effort) : "Default"}</span>
                <ChevronDown className="size-3 shrink-0 opacity-60" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" side="top" className="w-44">
                <DropdownMenuItem onClick={() => onEffort("")}>
                  <span className="flex-1 text-[12px]">Default</span>
                  {!effort ? <Check className="size-3.5 shrink-0 text-primary" /> : null}
                </DropdownMenuItem>
                {efforts.map((level) => (
                  <DropdownMenuItem key={level} onClick={() => onEffort(level)}>
                    <span className="flex-1 text-[12px]">{effortLabel(level)}</span>
                    {effort === level ? <Check className="size-3.5 shrink-0 text-primary" /> : null}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}

          {!compact && onToggleSide ? (
            <WithTooltip label={sideOpen ? "Close side chat" : "Open side chat"} side="top">
              <button
                type="button"
                aria-pressed={sideOpen}
                aria-label={sideOpen ? "Close side chat" : "Open side chat"}
                onClick={onToggleSide}
                className={cn(
                  "flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground",
                  sideOpen && "bg-accent/70 text-foreground"
                )}
              >
                <MessagesSquare className="size-3.5" />
              </button>
            </WithTooltip>
          ) : null}

          {canRetry && onRetry && !working ? (
            <WithTooltip label="Retry last turn" side="top">
              <button
                type="button"
                disabled={disabled || sending}
                aria-label="Retry last turn"
                onClick={() => onRetry()}
                className="flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground disabled:opacity-40"
              >
                <RotateCcw className="size-3.5" />
              </button>
            </WithTooltip>
          ) : null}

          <WithTooltip label={dictating ? "Stop dictating" : "Dictate"} side="top">
            <button
              type="button"
              disabled={disabled || sending}
              aria-label={dictating ? "Stop dictating" : "Dictate"}
              aria-pressed={dictating}
              onClick={() => void toggleDictation(areaRef.current)}
              className={cn(
                "flex size-7 items-center justify-center rounded-md transition-colors disabled:opacity-40",
                dictating
                  ? "bg-amber-500/20 text-amber-500"
                  : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
              )}
            >
              <Mic className="size-3.5" />
            </button>
          </WithTooltip>

          {showStop ? (
            <WithTooltip label="Stop (Esc)" side="top">
              <button
                type="button"
                aria-label="Stop response"
                onClick={onInterrupt}
                className="ml-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-foreground text-background transition-opacity hover:opacity-90"
              >
                <Square className="size-3 fill-current" />
              </button>
            </WithTooltip>
          ) : (
            <WithTooltip label="Send (Enter)" side="top">
              <button
                type="submit"
                aria-label="Send message"
                disabled={!canSend}
                className="ml-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-foreground text-background transition-opacity hover:opacity-90 disabled:opacity-25"
              >
                <ArrowUp className="size-4" />
              </button>
            </WithTooltip>
          )}
        </div>
      </div>
    </form>
  );
}
