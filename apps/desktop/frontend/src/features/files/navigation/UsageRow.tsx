import { cn } from "@/lib/utils";
import { getFileIcon } from "../fileIcons";
import { previewParts, type Usage, type UsageKind } from "./usages";

const BADGES: Partial<Record<UsageKind, { label: string; className: string }>> = {
  declaration: { label: "declaration", className: "bg-primary/15 text-primary" },
  lazy: { label: "lazy", className: "bg-amber-400/15 text-amber-600 dark:text-amber-400" },
  import: { label: "import", className: "bg-muted text-muted-foreground" },
};

/** One usage: its line with the name marked, and where it is. */
export function UsageRow({ usage }: { usage: Usage }) {
  const { Icon, className } = getFileIcon(usage.label);
  const badge = BADGES[usage.kind];
  const { before, name, after } = previewParts(usage);
  return (
    <>
      <Icon className={cn("size-4 shrink-0", className)} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-mono text-[12px]">
          {before}
          {name ? <mark className="rounded-sm bg-amber-400/30 text-foreground">{name}</mark> : null}
          {after}
        </span>
        <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
          {usage.label}:{usage.line}
        </span>
      </span>
      {badge ? (
        <span className={cn("shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium leading-none", badge.className)}>
          {badge.label}
        </span>
      ) : null}
    </>
  );
}
