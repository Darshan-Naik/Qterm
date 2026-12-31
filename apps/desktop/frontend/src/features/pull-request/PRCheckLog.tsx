import { ArrowLeft, CircleAlert, ExternalLink, RotateCw, ScrollText } from "lucide-react";
import { useQuery } from "qortex-query-react";
import { Button } from "@/components/ui/button";
import { DelayedLoading } from "@/components/ui/delayed-loading";
import { EmptyState } from "@/components/ui/empty-state";
import { IconButton } from "@/components/ui/icon-button";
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
      if (!res?.ok) throw new Error(res?.error || "Couldn’t load the log.");
      return res.log || "";
    },
    staleTime: 5 * 60_000,
    persist: false,
  });

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-1.5 border-b border-border/60 px-3 py-1.5">
        <IconButton size="md" label="Back (Esc)" autoFocus onClick={onBack}>
          <ArrowLeft />
        </IconButton>
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{check.name}</span>
        {check.runId ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => void act("Re-running failed jobs", () => RerunPullRequestChecks(path, number, check.runId ?? ""))}
          >
            <RotateCw />
            Re-run failed
          </Button>
        ) : null}
        {check.url ? (
          <IconButton size="md" label="Open on GitHub" onClick={() => BrowserOpenURL(check.url)}>
            <ExternalLink />
          </IconButton>
        ) : null}
      </div>
      <div className="min-h-0 flex-1 overflow-auto bg-muted/30">
        {log.data === undefined ? (
          log.error ? (
            <EmptyState icon={CircleAlert} title="Couldn’t load the log" description={errorText(log.error)} />
          ) : (
            <DelayedLoading label="Loading log…" />
          )
        ) : log.data ? (
          <pre className="selectable px-3 py-2 font-mono text-meta leading-[1.5] whitespace-pre-wrap break-all">
            {log.data.split("\n").map((line, i) => (
              <div key={i} className={line.startsWith("── ") ? "pt-1.5 font-semibold text-muted-foreground" : undefined}>
                {line || " "}
              </div>
            ))}
          </pre>
        ) : (
          <EmptyState icon={ScrollText} title="No log output" />
        )}
      </div>
    </div>
  );
}
