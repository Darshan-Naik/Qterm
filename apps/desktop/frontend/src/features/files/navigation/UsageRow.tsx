import { cn } from "@/lib/utils";
import { FileIcon } from "../FileIcon";
import { previewParts, type Usage, type UsageKind } from "./usages";

const BADGES: Partial<Record<UsageKind, { label: string; className: string }>> = {
  declaration: { label: "declaration", className: "bg-primary/15 text-primary" },
  lazy: { label: "lazy", className: "bg-status-waiting/15 text-status-waiting" },
  import: { label: "import", className: "bg-muted text-muted-foreground" },
};

/** One usage: its line with the name marked, and where it is. */
export function UsageRow({ usage }: { usage: Usage }) {
  const badge = BADGES[usage.kind];
  const { before, name, after } = previewParts(usage);
  return (
    <>
      <FileIcon path={usage.label} className="size-4" />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-mono text-xs">
          {before}
          {name ? <mark className="rounded-sm bg-status-waiting/30 text-foreground">{name}</mark> : null}
          {after}
        </span>
        <span className="mt-0.5 block truncate text-meta text-muted-foreground">
          {usage.label}:{usage.line}
        </span>
      </span>
      {badge ? (
        <span className={cn("shrink-0 rounded px-1.5 py-0.5 text-micro font-medium leading-none", badge.className)}>
          {badge.label}
        </span>
      ) : null}
    </>
  );
}
