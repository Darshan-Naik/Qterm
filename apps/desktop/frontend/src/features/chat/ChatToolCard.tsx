import { memo, useEffect, useMemo, useState } from "react";
import { ChevronRight, Loader2, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Reveal } from "@/components/ui/reveal";
import { ChatOrb } from "@/features/orb";
import { cn } from "@/lib/utils";
import { ChatDiffBlock } from "./ChatDiffBlock";
import { ChatFixes } from "./ChatFixes";
import { ChatInvocationChip } from "./ChatInvocationChip";
import { ChatStatusDot } from "./ChatStatusDot";
import { ChatSubAgentSteps } from "./ChatSubAgentSteps";
import { ChatToolInput } from "./ChatToolInput";
import { useChatTimeline } from "./chatTimelineContext";
import { diffStats, parseChatDiff } from "./chatDiff";
import { filePathOf, inputEditStats, relativeTo } from "./toolInput";
import { isShellTool, toolLook } from "./toolLook";
import { parseMcpToolName, skillOfToolCall } from "./invocations";
import type { ChatItem } from "./types";

/** One tool call: a row that reads as what it did, opening onto its input, diff and result. */
export const ChatToolCard = memo(function ChatToolCard({
  item,
  subSteps,
}: {
  item: ChatItem;
  /** The steps of the sub-agent this call started. */
  subSteps?: ChatItem[];
}) {
  const { cwd, disabled, onFix, onRunShell, onOpenFile, onOpenDiff } = useChatTimeline();
  const running = item.status === "running" || !!item.streaming;
  const isError = item.status === "error";
  const [userToggled, setUserToggled] = useState(false);
  const [open, setOpen] = useState(isError);
  const [rerunning, setRerunning] = useState(false);
  const shellish = isShellTool(item.name);
  const command = (item.summary || item.code || "").trim();
  const look = toolLook(item.name);
  // The MCP server or skill a call went through, as a chip after the verb.
  const mcpServer = parseMcpToolName(item.name || "")?.server;
  const skill = skillOfToolCall(item.name, item.input);
  const filePath = filePathOf(item.input);
  const summary = relativeTo(cwd, item.summary || "");
  const hasInput = item.input !== undefined && item.input !== null;
  const hasDetails = !!(item.diff || hasInput || item.result || item.summary || (shellish && command));

  const stats = useMemo(() => {
    if (item.diff) return diffStats(parseChatDiff(item.diff));
    return inputEditStats(item.input);
  }, [item.diff, item.input]);

  useEffect(() => {
    if (!userToggled && isError) setOpen(true);
  }, [isError, userToggled]);

  const toggle = () => {
    if (!hasDetails) return;
    setUserToggled(true);
    setOpen((v) => !v);
  };

  // A change that went through says only that it did: the diff already shows it.
  const showResult = !!item.result && !(stats && item.status === "done");

  return (
    <div className="text-[13px]">
      <div
        className={cn(
          "group/step relative flex w-full items-center gap-2 rounded-md py-1 pr-1 text-left transition-colors",
          isError ? "text-status-error" : "text-muted-foreground",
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
          className="absolute inset-0 rounded-md focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        />
        {running ? (
          <ChatOrb tool={item.name} size={16} className="pointer-events-none shrink-0" />
        ) : (
          <look.Icon className="pointer-events-none size-3.5 shrink-0 opacity-75" />
        )}
        <span className="pointer-events-none shrink-0 text-muted-foreground">{look.verb}</span>
        {mcpServer ? (
          <ChatInvocationChip kind="mcp" label={mcpServer} inline className="pointer-events-none mx-0 shrink-0" />
        ) : skill ? (
          <ChatInvocationChip kind="skill" label={skill} inline className="pointer-events-none mx-0 shrink-0" />
        ) : null}
        {filePath && onOpenFile && summary ? (
          <>
            <button
              type="button"
              onClick={() => onOpenFile(filePath)}
              title="Open the file"
              className="relative z-10 min-w-0 truncate font-mono text-[12px] text-foreground/85 underline-offset-2 transition-colors hover:text-primary hover:underline"
            >
              {summary}
            </button>
            <span className="flex-1" />
          </>
        ) : (
          <span className="pointer-events-none min-w-0 flex-1 truncate font-mono text-[12px] text-foreground/85">
            {summary}
          </span>
        )}
        {stats && (stats.additions > 0 || stats.deletions > 0) ? (
          <span className="pointer-events-none shrink-0 font-mono text-[11.5px] tabular-nums">
            {stats.additions > 0 ? <span className="text-status-success">+{stats.additions}</span> : null}
            {stats.deletions > 0 ? (
              <span className="ml-1.5 text-status-error">-{stats.deletions}</span>
            ) : null}
          </span>
        ) : null}
        <ChatStatusDot status={item.status} />
        {hasDetails ? (
          <ChevronRight
            className={cn(
              "pointer-events-none size-3 shrink-0 text-muted-foreground/60 transition-[transform,opacity]",
              open ? "rotate-90 opacity-100" : "opacity-0 group-hover/step:opacity-100"
            )}
          />
        ) : null}
      </div>

      {isError && item.fixes?.length && onFix ? (
        <ChatFixes fixes={item.fixes} onFix={onFix} disabled={disabled} className="ml-5 pb-1 pt-0.5" />
      ) : null}

      {subSteps?.length ? <ChatSubAgentSteps steps={subSteps} running={running} /> : null}

      {/* A sub-agent's own status line while it works, when its steps aren't streamed here. */}
      {running && !subSteps?.length && item.progress?.length ? (
        <p className="ml-5 truncate py-0.5 text-[11.5px] text-muted-foreground">
          {item.progress[item.progress.length - 1]}
        </p>
      ) : null}

      <Reveal open={open && hasDetails} className="ml-5 pb-1.5 pt-1">
        <div
          className={cn(
            "divide-y divide-border/50 overflow-hidden rounded-md border bg-card/70 text-[12px]",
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
            <p className="whitespace-pre-wrap break-words px-3 py-2 font-mono text-[11.5px] text-foreground/85">
              {item.summary}
            </p>
          ) : null}
          {showResult ? (
            <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words px-3 py-2 font-mono text-[11px] text-muted-foreground">
              {item.result}
            </pre>
          ) : null}
          {shellish && command && onRunShell ? (
            <div className="flex justify-end px-2.5 py-1.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-6 gap-1 px-2 text-[11px]"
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
