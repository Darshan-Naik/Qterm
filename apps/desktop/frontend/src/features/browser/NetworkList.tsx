import { Activity } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { cn } from "@/lib/utils";
import { LogList } from "./LogList";
import type { LogLayout } from "./logColumns";
import {
  formatDuration,
  formatSize,
  isFailedRequest,
  requestName,
  requestStatus,
  type NetworkEntry,
} from "./networkLog";

const HEAD = "truncate px-2 py-1 font-normal";
const CELL = "truncate px-2 py-1";
const NUMBER = `${CELL} text-right tabular-nums`;

type NetworkListProps = {
  entries: NetworkEntry[];
  /** Something was recorded, whatever the filter hides. */
  any: boolean;
  layout: LogLayout;
  onOpen: (entry: NetworkEntry) => void;
};

/** What the page asked the network for, one request a row. */
export function NetworkList({ entries, any, layout, onOpen }: NetworkListProps) {
  return (
    <LogList count={entries.length}>
      {entries.length === 0 ? (
        <div className="p-3">
          <EmptyState
            look="inline"
            icon={Activity}
            title={any ? "No matching requests" : "No requests yet"}
            description={any ? undefined : "Reload the page to record its requests."}
          />
        </div>
      ) : (
        <table className="w-full table-fixed border-collapse">
          <thead className="sticky top-0 bg-panel text-left text-muted-foreground">
            <tr className="border-b border-border/60">
              <th className={cn(HEAD, "w-16")}>Status</th>
              {layout.method ? <th className={cn(HEAD, "w-16")}>Method</th> : null}
              <th className={HEAD}>Name</th>
              {layout.type ? <th className={cn(HEAD, "w-16")}>Type</th> : null}
              {layout.size ? <th className={cn(HEAD, "w-18 text-right")}>Size</th> : null}
              {layout.time ? <th className={cn(HEAD, "w-18 text-right")}>Time</th> : null}
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => (
              <tr
                key={entry.id}
                tabIndex={0}
                onClick={() => onOpen(entry)}
                onKeyDown={(e) => {
                  if (e.key !== "Enter" && e.key !== " ") return;
                  e.preventDefault();
                  onOpen(entry);
                }}
                className={cn(
                  "cursor-pointer border-b border-border/40 hover:bg-hover focus-ring-inset",
                  isFailedRequest(entry) && "text-status-error"
                )}
              >
                <td className={cn(CELL, "tabular-nums")}>{requestStatus(entry)}</td>
                {layout.method ? <td className={CELL}>{entry.method}</td> : null}
                <td className={cn(CELL, "font-mono")} title={entry.url}>
                  {requestName(entry.url)}
                </td>
                {layout.type ? <td className={cn(CELL, "text-muted-foreground")}>{entry.type.toLowerCase()}</td> : null}
                {layout.size ? (
                  <td className={cn(NUMBER, "text-muted-foreground")}>{formatSize(entry.sizeBytes)}</td>
                ) : null}
                {layout.time ? <td className={cn(NUMBER, "text-muted-foreground")}>{formatDuration(entry.ms)}</td> : null}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </LogList>
  );
}
