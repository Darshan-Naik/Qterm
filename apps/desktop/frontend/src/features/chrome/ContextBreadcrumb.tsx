import { ChevronRight, GitBranch } from "lucide-react";
import { cn } from "@/lib/utils";
import type { CrumbSegment } from "./breadcrumb";

/** One-line location. Ancestors stay quiet; the last segment is the current place. */
export function ContextBreadcrumb({
  segments,
  emptyLabel = "No project selected",
}: {
  segments: CrumbSegment[];
  emptyLabel?: string;
}) {
  if (segments.length === 0) {
    return <span className="select-none text-[12.5px] leading-none text-muted-foreground">{emptyLabel}</span>;
  }

  return (
    <div className="flex min-w-0 max-w-full select-none items-center gap-1 text-[12.5px] leading-none">
      {segments.map((segment, index) => {
        const current = index === segments.length - 1;
        return (
          <span
            key={segment.kind}
            className={cn(
              "flex min-w-0 items-center gap-1 overflow-hidden",
              current ? "shrink" : "[flex-shrink:3]"
            )}
          >
            {index > 0 ? (
              <ChevronRight aria-hidden className="size-3 shrink-0 text-muted-foreground/70" />
            ) : null}
            {segment.kind === "worktree" ? (
              <GitBranch aria-hidden className="size-3 shrink-0 text-muted-foreground/80" />
            ) : null}
            {/* Keyed by text so a new name slides in. */}
            <span
              key={segment.label}
              className={cn(
                "motion-crumb min-w-0 shrink truncate py-0.5",
                current ? "font-medium text-foreground/95" : "text-foreground/70"
              )}
            >
              {segment.label}
            </span>
          </span>
        );
      })}
    </div>
  );
}
