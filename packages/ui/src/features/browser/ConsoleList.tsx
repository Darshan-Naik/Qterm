import { AlertCircle, AlertTriangle, Copy, Info, Terminal, type LucideIcon } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { IconButton } from "@/components/ui/icon-button";
import { formatClock } from "@/lib/formatTime";
import { cn } from "@/lib/utils";
import { isConsoleError, isConsoleProblem, type ConsoleEntry } from "./consoleLog";
import { copyText } from "./copyText";
import { LogList } from "./LogList";
import { requestName } from "./networkLog";

const LEVELS: Record<string, { label: string; tone: string; icon: LucideIcon }> = {
  error: { label: "ERR", tone: "text-status-error", icon: AlertCircle },
  warn: { label: "WARN", tone: "text-status-waiting", icon: AlertTriangle },
  info: { label: "INFO", tone: "text-status-running", icon: Info },
  debug: { label: "DEBUG", tone: "text-muted-foreground", icon: Terminal },
  log: { label: "LOG", tone: "text-muted-foreground", icon: Terminal },
};

type ConsoleListProps = {
  entries: ConsoleEntry[];
  /** Something was logged, whatever the filter hides. */
  any: boolean;
};

/** What the page wrote to its console, uncaught errors and failed loads too. */
export function ConsoleList({ entries, any }: ConsoleListProps) {
  return (
    <LogList count={entries.length}>
      {entries.length === 0 ? (
        <div className="p-3">
          <EmptyState look="inline" icon={Terminal} title={any ? "No matching messages" : "No console messages"} />
        </div>
      ) : (
        <ul className="divide-y divide-border/40">
          {entries.map((entry, i) => {
            const { label, tone, icon: Icon } = LEVELS[entry.level] ?? LEVELS.log;
            return (
              <li
                key={`${entry.at}-${i}`}
                className={cn(
                  "group/line flex items-start gap-2 px-2.5 py-1.5 font-mono text-meta hover:bg-hover",
                  isConsoleProblem(entry) && (isConsoleError(entry) ? "bg-status-error/6" : "bg-status-waiting/6")
                )}
              >
                <span className={cn("mt-px inline-flex w-14 shrink-0 items-center gap-1 text-micro font-semibold", tone)}>
                  <Icon className="size-3 shrink-0" />
                  {label}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="select-text whitespace-pre-wrap break-words text-foreground">{entry.text || "(empty)"}</div>
                  <div className="truncate text-micro text-muted-foreground" title={entry.source}>
                    {[entry.source && requestName(entry.source), formatClock(entry.at)].filter(Boolean).join(" · ")}
                  </div>
                </div>
                <IconButton
                  label="Copy message"
                  className="-my-0.5 opacity-0 focus-visible:opacity-100 group-hover/line:opacity-100"
                  onClick={() => copyText(entry.text, "Message")}
                >
                  <Copy />
                </IconButton>
              </li>
            );
          })}
        </ul>
      )}
    </LogList>
  );
}
