import { useEffect, useState } from "react";
import { History, Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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

/** Modal listing commits that touched a file; clicking one opens its diff. */
export function FileHistoryDialog({
  open,
  onOpenChange,
  projectId,
  repoPath,
  path,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
  repoPath: string;
  path: string;
}) {
  const key = `${repoPath}\0${path}`;
  const [entries, setEntries] = useState<HistoryEntry[] | null>(() => lastHistory.get(key) ?? null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || !repoPath || !path) return;
    let alive = true;
    setEntries(lastHistory.get(key) ?? null);
    setLoading(true);
    void GetGitFileHistory(repoPath, path, HISTORY_LIMIT)
      .then((list) => {
        if (!alive) return;
        const next = (list || []) as HistoryEntry[];
        lastHistory.set(key, next);
        setEntries(next);
      })
      .catch(() => {
        if (alive) setEntries((cur) => cur ?? []);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [open, key, repoPath, path]);

  const fileName = path.split("/").pop() || path;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md" className="gap-0 p-0" showClose>
        <DialogHeader className="border-b border-border/60 px-5 py-4">
          <div className="flex items-center gap-2 pr-8">
            <History className="size-4 text-muted-foreground" />
            <DialogTitle className="truncate">{fileName}</DialogTitle>
            {loading && entries !== null ? (
              <Loader2 className="size-3.5 animate-spin text-muted-foreground" />
            ) : null}
          </div>
          <DialogDescription className="truncate font-mono text-[11px]">
            {path}
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-[60vh] overflow-y-auto p-2">
          {entries === null ? (
            <div className="flex items-center justify-center gap-2 py-10 text-xs text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              Reading history…
            </div>
          ) : entries.length === 0 ? (
            <p className="px-3 py-8 text-center text-xs text-muted-foreground">
              No commits touch this file yet.
            </p>
          ) : (
            <ul className="space-y-0.5">
              {entries.map((entry) => (
                <li key={entry.hash}>
                  <button
                    type="button"
                    className="flex w-full cursor-pointer flex-col gap-0.5 rounded-md px-2.5 py-2 text-left transition-colors hover:bg-accent"
                    onClick={() => {
                      onOpenChange(false);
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
                    <span className="truncate text-[12.5px] text-foreground">{entry.subject}</span>
                    <span className="flex gap-2 text-[11px] text-muted-foreground">
                      <span className="font-mono">{entry.shortHash}</span>
                      <span className="min-w-0 truncate">{entry.author}</span>
                      <span className="ml-auto shrink-0">{formatTime(entry.ts)}</span>
                    </span>
                    {entry.oldPath ? (
                      <span className="truncate text-[11px] text-muted-foreground">
                        Renamed from {entry.oldPath}
                      </span>
                    ) : null}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
