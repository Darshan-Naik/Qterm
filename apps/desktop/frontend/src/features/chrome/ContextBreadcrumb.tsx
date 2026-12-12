import { cn } from "@/lib/utils";
import type { CrumbSegment } from "./breadcrumb";

/** One-line location. Ancestors stay quiet; the last segment is the current place. */
export function ContextBreadcrumb({ segments }: { segments: CrumbSegment[] }) {
  if (segments.length === 0) return null;

  return (
    <div className="flex min-w-0 max-w-full select-none items-center text-[12.5px] leading-none">
      {segments.map((segment, index) => {
        const current = index === segments.length - 1;
        return (
          <span
            key={segment.kind}
            className={cn(
              "flex min-w-0 items-center overflow-hidden",
              current ? "shrink" : "[flex-shrink:3]"
            )}
          >
            {index > 0 ? (
              <span className="shrink-0 px-1.5 text-muted-foreground/45">›</span>
            ) : null}
            <span
              className={cn(
                "min-w-0 shrink truncate",
                current ? "font-medium text-foreground/95" : "text-foreground/65"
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
