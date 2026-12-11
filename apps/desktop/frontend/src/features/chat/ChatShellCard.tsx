import { useState } from "react";
import { Loader2, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ChatItem } from "./types";

export function ChatShellCard({
  item,
  disabled,
  onRun,
}: {
  item: ChatItem;
  disabled?: boolean;
  onRun?: (command: string) => void | Promise<void>;
}) {
  const [running, setRunning] = useState(false);
  const command = item.code || item.summary || "";
  const busy = running || item.status === "running";

  const run = async () => {
    if (!command || disabled || busy || !onRun) return;
    setRunning(true);
    try {
      await onRun(command);
    } finally {
      setRunning(false);
    }
  };

  return (
    <div
      className={cn(
        "overflow-hidden rounded-lg border border-border/50 bg-muted/15 text-[12.5px]",
        item.status === "error" && "border-destructive/40"
      )}
    >
      <div className="flex items-center gap-2 border-b border-border/40 px-3 py-1.5">
        <span className="font-medium text-foreground">{item.name || "Shell"}</span>
        <span className="text-[11px] uppercase tracking-wide text-muted-foreground">
          {item.language || "shell"}
        </span>
        <div className="ml-auto">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 gap-1 px-2 text-[11px]"
            disabled={disabled || busy || !command}
            onClick={() => void run()}
          >
            {busy ? <Loader2 className="size-3 animate-spin" /> : <Play className="size-3" />}
            Run
          </Button>
        </div>
      </div>
      <pre className="max-h-48 overflow-auto whitespace-pre-wrap px-3 py-2 font-mono text-[11.5px] text-foreground/90">
        {command}
      </pre>
    </div>
  );
}
