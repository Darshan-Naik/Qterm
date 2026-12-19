import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ProviderUpdate } from "./types";

/** The last update's progress or outcome, with its output when it failed. */
export function ProviderRunNote({ run }: { run: ProviderUpdate["run"] }) {
  const [open, setOpen] = useState(false);
  if (run.status === "idle" || !run.message) return null;
  return (
    <div className="mt-2">
      <div className="flex items-start justify-between gap-3">
        <p
          aria-live="polite"
          className={cn(
            "break-words text-[11.5px] leading-snug",
            run.status === "failed" && "text-destructive",
            run.status === "unchanged" && "text-amber-600 dark:text-amber-400",
            run.status === "succeeded" &&
              "text-emerald-600 dark:text-emerald-400",
            (run.status === "running" || run.status === "queued") &&
              "text-muted-foreground",
          )}
        >
          {run.message}
        </p>
        {run.output ? (
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="inline-flex shrink-0 cursor-pointer items-center gap-0.5 text-[11px] text-muted-foreground hover:text-foreground"
          >
            {open ? (
              <ChevronDown className="size-3" />
            ) : (
              <ChevronRight className="size-3" />
            )}
            Output
          </button>
        ) : null}
      </div>
      {open && run.output ? (
        <pre className="mt-2 max-h-48 overflow-auto rounded-md border border-border/50 bg-muted/30 p-2.5 font-mono text-[10.5px] leading-relaxed text-muted-foreground">
          {run.output}
        </pre>
      ) : null}
    </div>
  );
}
