import { useEffect, useState } from "react";
import { ChevronRight, Loader2, Play, Terminal, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ChatItem } from "./types";

/** Flat borderless step row inside the grouped timeline; expands a compact detail box on click. */
export function ChatToolCard({
  item,
  disabled,
  onRunShell,
}: {
  item: ChatItem;
  disabled?: boolean;
  onRunShell?: (command: string) => void | Promise<void>;
}) {
  const running = item.status === "running" || !!item.streaming;
  const isError = item.status === "error";
  const [userToggled, setUserToggled] = useState(false);
  const [open, setOpen] = useState(isError);
  const [rerunning, setRerunning] = useState(false);
  const shellish = isShellTool(item.name);
  const command = (item.summary || item.code || "").trim();
  const hasDetails = !!(item.summary || item.result || (shellish && command));

  useEffect(() => {
    if (!userToggled && isError) setOpen(true);
  }, [isError, userToggled]);

  return (
    <div className="text-[12.5px]">
      <button
        type="button"
        disabled={!hasDetails}
        className={cn(
          "group/step flex w-full items-center gap-2 rounded-md py-1 pr-1 text-left transition-colors",
          hasDetails && "hover:text-foreground",
          isError ? "text-destructive" : "text-muted-foreground"
        )}
        onClick={() => {
          if (!hasDetails) return;
          setUserToggled(true);
          setOpen((v) => !v);
        }}
      >
        {running ? (
          <Loader2 className="size-3.5 shrink-0 animate-spin text-status-running" />
        ) : shellish ? (
          <Terminal className="size-3.5 shrink-0 opacity-70" />
        ) : (
          <Wrench className="size-3.5 shrink-0 opacity-70" />
        )}
        <span className="shrink-0 font-medium text-foreground/85">{item.name || "Tool"}</span>
        {item.summary ? (
          <span className="min-w-0 flex-1 truncate font-mono text-[11.5px] text-muted-foreground/80">
            {item.summary}
          </span>
        ) : (
          <span className="min-w-0 flex-1" />
        )}
        <StatusDot status={item.status} />
        {hasDetails ? (
          <ChevronRight
            className={cn(
              "size-3.5 shrink-0 text-muted-foreground/60 transition-transform",
              open && "rotate-90"
            )}
          />
        ) : null}
      </button>

      {open && hasDetails ? (
        <div
          className={cn(
            "mb-1.5 ml-5 mt-1 divide-y divide-border/50 overflow-hidden rounded-md border bg-card/70 text-[12px]",
            isError ? "border-destructive/40" : "border-border/60"
          )}
        >
          {item.summary ? (
            <p className="whitespace-pre-wrap break-words px-3 py-2 font-mono text-[11.5px] text-foreground/85">
              {item.summary}
            </p>
          ) : null}
          {item.result ? (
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
      ) : null}
    </div>
  );
}

function isShellTool(name?: string) {
  const n = (name || "").toLowerCase();
  return n === "bash" || n === "shell" || n.includes("shell") || n.includes("bash");
}

function StatusDot({ status }: { status?: string }) {
  const tone =
    status === "error"
      ? "bg-status-error"
      : status === "running"
        ? "bg-status-running"
        : status === "pending"
          ? "bg-status-waiting"
          : "bg-status-success/80";
  return <span className={cn("size-1.5 shrink-0 rounded-full", tone)} aria-hidden />;
}
