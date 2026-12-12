import { ArrowLeft, ExternalLink, Loader2, RotateCw } from "lucide-react";
import { useQuery } from "qortex-query-react";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import { BrowserOpenURL } from "../../../wailsjs/runtime/runtime";
import { GetPullRequestCheckLog, RerunPullRequestChecks } from "../../../wailsjs/go/main/App";
import { errorText, type PRAct, type PullRequestCheck } from "./types";

/** A failing GitHub Actions job's failed-step log, in a pane over the panel. */
export function PRCheckLog({
  path,
  number,
  check,
  act,
  onBack,
}: {
  path: string;
  number: number;
  check: PullRequestCheck;
  act: PRAct;
  onBack: () => void;
}) {
  const log = useQuery(["pr-check-log", path, check.jobId ?? ""], {
    fetcher: async () => {
      const res = await GetPullRequestCheckLog(path, check.jobId ?? "");
      if (!res?.ok) throw new Error(res?.error || "Could not load the log.");
      return res.log || "";
    },
    staleTime: 5 * 60_000,
    persist: false,
  });

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-1.5 border-b border-border/60 px-3 py-1.5">
        <WithTooltip label="Back (Esc)">
          <Button size="icon" variant="ghost" className="size-7" autoFocus aria-label="Back" onClick={onBack}>
            <ArrowLeft className="size-3.5" />
          </Button>
        </WithTooltip>
        <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium">{check.name}</span>
        {check.runId ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => void act("Re-running failed jobs", () => RerunPullRequestChecks(path, number, check.runId ?? ""))}
          >
            <RotateCw className="size-3.5" />
            Re-run failed
          </Button>
        ) : null}
        {check.url ? (
          <WithTooltip label="Open on GitHub">
            <Button size="icon" variant="ghost" className="size-7" aria-label="Open on GitHub" onClick={() => BrowserOpenURL(check.url)}>
              <ExternalLink className="size-3.5" />
            </Button>
          </WithTooltip>
        ) : null}
      </div>
      <div className="min-h-0 flex-1 overflow-auto bg-muted/30">
        {log.data === undefined ? (
          log.error ? (
            <p className="px-4 py-6 text-center text-[11.5px] text-destructive">{errorText(log.error)}</p>
          ) : (
            <div className="flex items-center justify-center gap-2 py-10 text-xs text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              Loading log
            </div>
          )
        ) : log.data ? (
          <pre className="selectable px-3 py-2 font-mono text-[11px] leading-[1.5] whitespace-pre-wrap break-all">
            {log.data.split("\n").map((line, i) => (
              <div key={i} className={line.startsWith("── ") ? "pt-1.5 font-semibold text-muted-foreground" : undefined}>
                {line || " "}
              </div>
            ))}
          </pre>
        ) : (
          <p className="px-4 py-6 text-center text-xs text-muted-foreground">No log output.</p>
        )}
      </div>
    </div>
  );
}
