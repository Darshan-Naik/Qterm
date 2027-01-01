import { memo, useMemo, useState } from "react";
import { Bot, ChevronRight, Loader2, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Reveal } from "@/components/ui/reveal";
import { ChatOrb } from "@/features/orb";
import { PromptChip } from "@/features/prompt";
import { appToolName } from "@/features/prompt/invocations";
import { cn } from "@/lib/utils";
import { ChatDiffBlock } from "./ChatDiffBlock";
import { ChatFileRead } from "./ChatFileRead";
import { ChatFixes } from "./ChatFixes";
import { ChatSubAgentSteps } from "./ChatSubAgentSteps";
import { ChatToolImages } from "./ChatToolImages";
import { ChatToolInput } from "./ChatToolInput";
import { OwnToolBadge } from "./OwnToolBadge";
import { ToolLineStats } from "./ToolLineStats";
import { useChatTimeline } from "./chatTimelineContext";
import { diffStats, parseChatDiff } from "./chatDiff";
import { parseReadResult } from "./readResult";
import { isDelegateTool } from "./timeline";
import { isDeclined } from "./toolCalls";
import { callSummary, filePathOf, inputEditStats } from "./toolInput";
import { isShellTool, toolInvocation, toolLook, type ToolPhase } from "./toolLook";
import type { ChatItem } from "./types";
import { useKeptOpen } from "./useKeptOpen";
import { useOwnToolTarget } from "./useOwnToolTarget";

/** One tool call: a row that reads as what it did, opening onto its input, diff and result. */
export const ChatToolCard = memo(function ChatToolCard({
  item,
  subSteps,
  nested = false,
}: {
  item: ChatItem;
  /** The steps of the sub-agent this call started. */
  subSteps?: ChatItem[];
  /** A sub-agent's own step: what it is tagged with is the agent it ran under. */
  nested?: boolean;
}) {
  const { cwd, disabled, waitingCalls, onFix, onRunShell, onOpenFile, onOpenDiff, onOpenTask } =
    useChatTimeline();
  const running = item.status === "running" || !!item.streaming;
  // The user said no to it: it didn't run, and it didn't fail either.
  const declined = isDeclined(item);
  const isError = item.status === "error" && !declined;
  const waiting = running && waitingCalls.has(item.id);
  const phase: ToolPhase = waiting ? "waiting" : running ? "running" : declined ? "declined" : isError ? "failed" : "done";
  // Its own messages and steps are a conversation, kept under the agent's id.
  const canOpenAgent = !!onOpenTask && !!item.agentId && isDelegateTool(item) && !nested;
  const [open, setOpen] = useKeptOpen(item.id);
  const [rerunning, setRerunning] = useState(false);
  const shellish = isShellTool(item.name);
  const command = (item.summary || item.code || "").trim();
  const own = appToolName(item.name) !== null;
  const ownTarget = useOwnToolTarget(item);
  const look = toolLook(item.name, phase, item.input);
  const invocation = toolInvocation(item.name, item.input);
  const filePath = filePathOf(item.input);
  // While it waits the request says what it is of.
  const summary = waiting ? "" : callSummary(item.summary || "", item.input, cwd) || ownTarget;
  const hasInput = item.input !== undefined && item.input !== null;
  const hasDetails = !!(item.diff || hasInput || item.result || item.summary || (shellish && command));

  // Nothing was written by an edit that was declined or failed.
  const wrote = !declined && !isError;
  const stats = useMemo(() => {
    if (!wrote) return null;
    if (item.diff) return diffStats(parseChatDiff(item.diff));
    return inputEditStats(item.input);
  }, [wrote, item.diff, item.input]);

  const toggle = () => {
    if (!hasDetails) return;
    setOpen((v) => !v);
  };

  // A change that went through says only that it did: the diff already shows it.
  const showResult = !!item.result && !(stats && item.status === "done");

  const read = useMemo(
    () => (open && item.name === "Read" && filePath && !isError ? parseReadResult(item.result ?? "") : null),
    [open, item.name, item.result, filePath, isError]
  );

  return (
    <div className="text-sm" data-chat-item={item.id}>
      <div
        className={cn(
          "group/step relative flex w-full items-center gap-2 rounded-md py-1 text-left text-muted-foreground transition-colors",
          hasDetails && "hover:text-foreground"
        )}
      >
        {/* The whole row toggles; the file name sits above it as its own link. */}
        <button
          type="button"
          disabled={!hasDetails}
          aria-expanded={open}
          aria-label={`${look.verb} ${summary}`}
          onClick={toggle}
          className="absolute inset-0 rounded-md focus-ring"
        />
        {running ? (
          <ChatOrb
            kind={waiting ? "waiting" : undefined}
            tool={waiting ? undefined : item.name}
            size={16}
            className="pointer-events-none shrink-0"
          />
        ) : own ? null : (
          <look.Icon
            className={cn(
              "pointer-events-none size-3.5 shrink-0",
              isError ? "text-status-error" : look.tone
            )}
          />
        )}
        {own ? <OwnToolBadge /> : null}
        <span className={cn("pointer-events-none shrink-0", isError && "text-status-error")}>{look.verb}</span>
        {invocation ? (
          <PromptChip {...invocation} icon={null} className="pointer-events-none shrink-0" />
        ) : null}
        {filePath && onOpenFile && summary ? (
          <>
            <button
              type="button"
              onClick={() => onOpenFile(filePath)}
              title={filePath}
              className="focus-ring rounded-sm relative z-10 min-w-0 truncate font-mono text-xs text-foreground/85 underline-offset-2 transition-colors hover:text-primary hover:underline"
            >
              {summary}
            </button>
            <span className="flex-1" />
          </>
        ) : (
          <span className="pointer-events-none min-w-0 flex-1 truncate font-mono text-xs text-foreground/85">
            {summary}
          </span>
        )}
        {stats ? (
          <ToolLineStats
            {...stats}
            onOpen={
              filePath && onOpenDiff
                ? // No diff of the file to open (committed since, say): the edit's own lines are under its row.
                  () => void onOpenDiff(filePath).then((opened) => !opened && setOpen(true))
                : undefined
            }
          />
        ) : null}
        {hasDetails ? (
          <ChevronRight
            className={cn(
              "pointer-events-none size-3 shrink-0 opacity-0 transition-[rotate,opacity] group-hover/step:opacity-100 pointer-coarse:opacity-100",
              open && "rotate-90 opacity-100"
            )}
          />
        ) : null}
      </div>

      {isError && item.fixes?.length && onFix ? (
        <ChatFixes fixes={item.fixes} onFix={onFix} disabled={disabled} className="ml-5 pb-1 pt-0.5" />
      ) : null}

      {item.images?.length ? <ChatToolImages paths={item.images} /> : null}

      {canOpenAgent ? (
        <button
          type="button"
          onClick={() => onOpenTask?.({ id: item.agentId!, kind: "agent", description: item.summary || "" })}
          className="ml-5 inline-flex items-center gap-1 rounded-sm py-0.5 text-xs text-primary underline-offset-2 hover:underline focus-ring"
        >
          <Bot className="size-3" />
          Open the agent’s conversation
        </button>
      ) : null}

      {subSteps?.length ? <ChatSubAgentSteps callId={item.id} steps={subSteps} running={running} /> : null}

      {/* A sub-agent's own status line while it works, when its steps aren't streamed here. */}
      {running && !subSteps?.length && item.progress?.length ? (
        <p className="ml-5 truncate py-0.5 text-xs text-muted-foreground">
          {item.progress[item.progress.length - 1]}
        </p>
      ) : null}

      <Reveal open={open && hasDetails} className="ml-5 pb-1.5 pt-1">
        <div
          className={cn(
            "divide-y divide-border/50 overflow-hidden rounded-md border bg-card/70 text-xs",
            isError ? "border-status-error/40" : "border-border/60"
          )}
        >
          {item.diff ? (
            <ChatDiffBlock diff={item.diff} path={filePath ?? undefined} cwd={cwd} onOpenDiff={onOpenDiff} />
          ) : hasInput ? (
            <div className="py-1">
              <ChatToolInput input={item.input} cwd={cwd} pathShown={!!filePath} onOpenDiff={onOpenDiff} />
            </div>
          ) : item.summary ? (
            <p className="whitespace-pre-wrap break-words px-3 py-2 font-mono text-xs text-foreground/85">
              {item.summary}
            </p>
          ) : null}
          {showResult && read && filePath ? (
            <ChatFileRead path={filePath} read={read} />
          ) : showResult ? (
            <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words px-3 py-2 font-mono text-meta text-muted-foreground">
              {item.result}
            </pre>
          ) : null}
          {shellish && command && onRunShell ? (
            <div className="flex justify-end px-2.5 py-1.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="gap-1 px-2 text-meta"
                disabled={disabled || rerunning || running}
                onClick={(e) => {
                  e.stopPropagation();
                  setRerunning(true);
                  void Promise.resolve(onRunShell(command)).finally(() => setRerunning(false));
                }}
              >
                {rerunning ? <Loader2 className="size-3 animate-spin" /> : <Play className="size-3" />}
                Run again
              </Button>
            </div>
          ) : null}
        </div>
      </Reveal>
    </div>
  );
});
