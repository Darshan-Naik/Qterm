import { useCallback, useEffect, useState } from "react";
import { FolderOpen, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/lib/errorMessage";
import { cn } from "@/lib/utils";
import { McpServerLog, OpenInFinder } from "../../../wailsjs/go/main/App";
import type { McpLogTarget } from "./mcpLogTarget";
import type { McpServerLogResult } from "./types";

/** To the second: a connection's steps are moments apart. */
function clock(at?: number): string {
  if (!at) return "";
  return new Date(at).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });
}

/** What the agent logged about one tool server's connection. */
export function McpLog({ target }: { target: McpLogTarget }) {
  const [log, setLog] = useState<McpServerLogResult | null>(null);
  const [reading, setReading] = useState(true);

  const read = useCallback(async () => {
    setReading(true);
    try {
      const next = await McpServerLog(target.sessionId, target.projectId, target.adapterId, target.server);
      setLog(next as unknown as McpServerLogResult);
    } catch (e) {
      toast.error(errorMessage(e, "Couldn't read the log"));
    } finally {
      setReading(false);
    }
  }, [target]);

  useEffect(() => {
    void read();
  }, [read]);

  const lines = log?.lines ?? [];
  const folder = log?.folder;
  return (
    <div className="flex min-h-0 flex-col gap-3">
      {lines.length ? (
        <div className="max-h-80 select-text overflow-auto rounded-md border border-border/60 bg-muted/30 px-3 py-2 font-mono text-[11px] leading-[1.6]">
          {lines.map((line, i) => (
            <div
              key={i}
              className={cn("whitespace-pre-wrap break-words", line.error ? "text-destructive" : "text-muted-foreground")}
            >
              {line.at ? <span className="opacity-60">{clock(line.at)} </span> : null}
              {line.text}
            </div>
          ))}
        </div>
      ) : (
        <p className="text-[12.5px] text-muted-foreground">
          {reading ? "Reading…" : "The agent hasn't logged anything about this server here."}
        </p>
      )}
      <div className="flex justify-end gap-2">
        {folder ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => void OpenInFinder(folder).catch((e) => toast.error(errorMessage(e, "Couldn't open the folder")))}
          >
            <FolderOpen className="size-3.5" />
            Open folder
          </Button>
        ) : null}
        <Button size="sm" variant="outline" disabled={reading} onClick={() => void read()}>
          <RefreshCw className={cn("size-3.5", reading && "animate-spin")} />
          Refresh
        </Button>
      </div>
    </div>
  );
}
