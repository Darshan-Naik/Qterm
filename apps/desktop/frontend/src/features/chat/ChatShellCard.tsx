import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Check,
  Copy,
  Loader2,
  Play,
  RotateCw,
  Square,
  TerminalSquare,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { WriteSession } from "../../../wailsjs/go/main/App";
import { Button } from "@/components/ui/button";
import { openWebLink } from "@/features/browser/openLink";
import { createPanelTerminalSession, showSessionBelow } from "@/lib/terminalPanel";
import { cn } from "@/lib/utils";
import {
  chatRunKey,
  clearChatRun,
  commandOfBlock,
  startChatRun,
  stopChatRun,
  useChatRun,
} from "./chatRuns";
import { useChatTimeline } from "./chatTimelineContext";
import type { ChatItem } from "./types";

const URL_RE = /https?:\/\/[^\s<>"'`)\]]+/g;

function renderLinkifiedOutput(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  URL_RE.lastIndex = 0;
  let last = 0;
  let m: RegExpExecArray | null;
  let key = 0;

  while ((m = URL_RE.exec(text))) {
    // Trim trailing sentence punctuation that is rarely part of a URL.
    const raw = m[0];
    const url = raw.replace(/[.,;:!?]+$/, "");
    if (m.index > last) parts.push(text.slice(last, m.index));
    parts.push(
      <a
        key={key++}
        href={url}
        onClick={(e) => openWebLink(url, e)}
        className="text-primary underline decoration-primary/50 underline-offset-2 hover:opacity-80"
      >
        {url}
      </a>
    );
    last = m.index + url.length;
    URL_RE.lastIndex = last;
  }

  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

function terminalNameFor(command: string): string {
  const first = command.split("\n")[0]?.trim() || "Shell";
  return first.length > 36 ? `${first.slice(0, 35)}…` : first;
}

export function ChatShellCard({
  item,
  disabled,
  onRun,
}: {
  item: ChatItem;
  disabled?: boolean;
  onRun?: (command: string) => void | Promise<void>;
}) {
  const { sessionId, cwd, projectId } = useChatTimeline();
  const [fallbackRunning, setFallbackRunning] = useState(false);
  const [openingTerminal, setOpeningTerminal] = useState(false);
  const [copied, setCopied] = useState(false);
  const outputRef = useRef<HTMLPreElement>(null);
  const stickToBottomRef = useRef(true);

  const rawCommand = item.code || item.summary || "";
  const command = useMemo(() => commandOfBlock(rawCommand), [rawCommand]);
  const runKey = useMemo(
    () => chatRunKey(sessionId, item.id, command),
    [sessionId, item.id, command]
  );
  const run = useChatRun(runKey);

  const isRunning = Boolean(run?.running || fallbackRunning || item.status === "running");
  const hasRun = Boolean(run);

  // Keep streaming output pinned to the bottom unless the user scrolled up to read.
  useEffect(() => {
    const el = outputRef.current;
    if (!el || !stickToBottomRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [run?.output, run?.running, run?.error]);

  const copy = () => {
    if (!rawCommand) return;
    void navigator.clipboard?.writeText(rawCommand).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    });
  };

  const runInline = async () => {
    if (!command || disabled || isRunning) return;
    stickToBottomRef.current = true;

    const result = await startChatRun({
      key: runKey,
      sessionId,
      cwd,
      command,
    });
    if (result.ok) return;

    if (result.unavailable && onRun) {
      setFallbackRunning(true);
      try {
        await onRun(command);
      } finally {
        setFallbackRunning(false);
      }
      return;
    }

    toast.error(result.error || "Could not run command");
  };

  const openInTerminal = async () => {
    if (!command || disabled || openingTerminal) return;
    setOpeningTerminal(true);
    try {
      const term = await createPanelTerminalSession(projectId, terminalNameFor(command), cwd);
      await showSessionBelow(term);
      await WriteSession(term.id, `${command}\r`);
    } catch {
      // Fallback for windows without a bottom terminal drawer (e.g. overlay).
      if (onRun) {
        try {
          await onRun(command);
        } catch (err) {
          toast.error(
            String((err as { message?: string })?.message || err || "Could not open in terminal")
          );
        }
      } else {
        toast.error("Could not open in terminal");
      }
    } finally {
      setOpeningTerminal(false);
    }
  };

  const statusBadge = (() => {
    if (isRunning) {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-[color:var(--color-status-running)]/15 px-2 py-0.5 text-[10.5px] font-medium text-[color:var(--color-status-running)]">
          <Loader2 className="size-2.5 animate-spin" />
          Running…
        </span>
      );
    }
    if (!run) return null;
    if (run.stopped) {
      return (
        <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[10.5px] font-medium text-muted-foreground">
          Stopped
        </span>
      );
    }
    if (run.exitCode === 0 && !run.error) {
      return (
        <span className="inline-flex items-center rounded-full bg-[color:var(--color-status-success)]/15 px-2 py-0.5 text-[10.5px] font-medium text-[color:var(--color-status-success)]">
          Finished
        </span>
      );
    }
    return (
      <span className="inline-flex items-center rounded-full bg-destructive/15 px-2 py-0.5 text-[10.5px] font-medium text-destructive">
        {run.exitCode !== null ? `Failed · exit ${run.exitCode}` : "Failed"}
      </span>
    );
  })();

  const hasErrorBorder =
    item.status === "error" ||
    Boolean(run && !run.running && !run.stopped && (run.error || (run.exitCode !== null && run.exitCode !== 0)));

  const showOutput = Boolean(run && (run.output || run.running || run.error));

  return (
    <div
      className={cn(
        "overflow-hidden rounded-lg border border-border/50 bg-muted/15 text-[12.5px]",
        hasErrorBorder && "border-destructive/40"
      )}
    >
      <div className="flex flex-wrap items-center gap-2 border-b border-border/40 px-3 py-1.5">
        <span className="font-medium text-foreground">{item.name || "Shell"}</span>
        <span className="text-[11px] uppercase tracking-wide text-muted-foreground">
          {item.language || "shell"}
        </span>
        {statusBadge}
        <div className="ml-auto flex items-center gap-1">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 gap-1 px-2 text-[11px] text-muted-foreground hover:text-foreground"
            disabled={!rawCommand}
            onClick={copy}
          >
            {copied ? <Check className="size-3 text-emerald-500" /> : <Copy className="size-3" />}
            {copied ? "Copied" : "Copy"}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 gap-1 px-2 text-[11px] text-muted-foreground hover:text-foreground"
            disabled={disabled || !command || openingTerminal}
            title="Run in terminal drawer"
            onClick={() => void openInTerminal()}
          >
            {openingTerminal ? (
              <Loader2 className="size-3 animate-spin" />
            ) : (
              <TerminalSquare className="size-3" />
            )}
            <span className="hidden sm:inline">Open in terminal</span>
          </Button>
          {hasRun ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 gap-1 px-2 text-[11px] text-muted-foreground hover:text-foreground"
              onClick={() => clearChatRun(runKey)}
            >
              <X className="size-3" />
              Clear
            </Button>
          ) : null}
          {isRunning && run?.runId ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 gap-1 border-destructive/40 px-2 text-[11px] text-destructive hover:bg-destructive/10"
              onClick={() => void stopChatRun(runKey)}
            >
              <Square className="size-2.5 fill-current" />
              Stop
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 gap-1 px-2 text-[11px]"
              disabled={disabled || isRunning || !command}
              onClick={() => void runInline()}
            >
              {isRunning ? (
                <Loader2 className="size-3 animate-spin" />
              ) : hasRun ? (
                <RotateCw className="size-3" />
              ) : (
                <Play className="size-3" />
              )}
              {hasRun ? "Run again" : "Run"}
            </Button>
          )}
        </div>
      </div>

      <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words px-3 py-2 font-mono text-[11.5px] text-foreground/90">
        {rawCommand}
      </pre>

      {showOutput && run ? (
        <div className="border-t border-border/50 bg-background/60">
          {run.truncated ? (
            <div className="border-b border-border/30 px-3 py-1 text-[10.5px] text-muted-foreground">
              Showing recent output…
            </div>
          ) : null}
          <pre
            ref={outputRef}
            onScroll={(e) => {
              const el = e.currentTarget;
              stickToBottomRef.current =
                el.scrollHeight - el.scrollTop - el.clientHeight < 28;
            }}
            className="max-h-64 overflow-auto whitespace-pre-wrap break-words px-3 py-2 font-mono text-[11px] leading-relaxed text-foreground/85"
          >
            {run.output ? (
              renderLinkifiedOutput(run.output)
            ) : run.running ? (
              <span className="text-muted-foreground">Waiting for output…</span>
            ) : null}
            {run.error ? (
              <span className="mt-1 block text-destructive">{run.error}</span>
            ) : null}
          </pre>
        </div>
      ) : null}
    </div>
  );
}
