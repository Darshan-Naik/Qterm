import { useState } from "react";
import { History, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { WithTooltip } from "@/components/ui/tooltip";
import { formatTime } from "@/lib/formatTime";
import { GetGitFileHistory } from "../../../wailsjs/go/main/App";
import { openDiffViewer } from "./open";

type HistoryEntry = {
  hash: string;
  shortHash: string;
  author: string;
  ts: number;
  subject: string;
  path: string;
  oldPath?: string;
};

// The last history per file, so the list opens on it and refreshes behind.
const lastHistory = new Map<string, HistoryEntry[]>();
const HISTORY_LIMIT = 100;

/** Commits that touched this file, newest first; each opens what it changed. */
export function FileHistoryButton({ projectId, repoPath, path }: { projectId: string; repoPath: string; path: string }) {
  const key = `${repoPath}\0${path}`;
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<HistoryEntry[] | null>(null);
  const [loading, setLoading] = useState(false);

  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) return;
    setEntries(lastHistory.get(key) ?? null);
    setLoading(true);
    void GetGitFileHistory(repoPath, path, HISTORY_LIMIT)
      .then((list) => {
        const next = (list || []) as HistoryEntry[];
        lastHistory.set(key, next);
        setEntries(next);
      })
      .catch(() => setEntries((cur) => cur ?? []))
      .finally(() => setLoading(false));
  };

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <WithTooltip label="File history" disabled={open}>
        <PopoverTrigger asChild>
          <Button type="button" size="sm" variant="ghost" className="h-7 gap-1.5 px-2 text-[11px]">
            <History className="size-3.5" />
            History
          </Button>
        </PopoverTrigger>
      </WithTooltip>
      <PopoverContent className="w-[24rem] overflow-y-auto p-1">
        {entries === null ? (
          <div className="flex items-center justify-center py-4 text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
          </div>
        ) : entries.length === 0 ? (
          <p className="px-2 py-3 text-[12px] text-muted-foreground">{loading ? "Reading history…" : "No commits yet"}</p>
        ) : (
          <ul>
            {entries.map((entry) => (
              <li key={entry.hash}>
                <button
                  type="button"
                  className="flex w-full flex-col gap-0.5 rounded-md px-2 py-1.5 text-left hover:bg-accent"
                  onClick={() => {
                    setOpen(false);
                    openDiffViewer({
                      projectId,
                      repoPath,
                      path: entry.path,
                      staged: false,
                      commit: entry.hash,
                      oldPath: entry.oldPath,
                    });
                  }}
                >
                  <span className="truncate text-[12.5px]">{entry.subject}</span>
                  <span className="flex gap-2 text-[11px] text-muted-foreground">
                    <span className="font-mono">{entry.shortHash}</span>
                    <span className="min-w-0 truncate">{entry.author}</span>
                    <span className="ml-auto shrink-0">{formatTime(entry.ts)}</span>
                  </span>
                  {entry.oldPath ? (
                    <span className="truncate text-[11px] text-muted-foreground">Renamed from {entry.oldPath}</span>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
