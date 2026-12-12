import { getFileIcon } from "@/features/files";
import { cn } from "@/lib/utils";
import { MatchText } from "@/components/ui/match-text";

/** A file result row: icon, file name, and optional parent directory with matched letters highlighted. */
export function FileResultRow({
  path,
  indexes,
  baseIndexes,
  dirIndexes,
  hideDir = false,
  tag,
}: {
  path: string;
  indexes?: readonly number[];
  baseIndexes?: readonly number[];
  dirIndexes?: readonly number[];
  hideDir?: boolean;
  tag?: string;
}) {
  const slash = path.lastIndexOf("/");
  const base = path.slice(slash + 1);
  const dir = slash >= 0 ? path.slice(0, slash) : "";
  const { Icon, className } = getFileIcon(path);
  const useSplit = baseIndexes !== undefined || dirIndexes !== undefined;

  return (
    <>
      <Icon className={cn("size-4 shrink-0", className)} />
      <span className="min-w-0 flex-1 truncate">
        {useSplit ? (
          <MatchText text={base || path} indexes={baseIndexes} />
        ) : (
          <MatchText text={base || path} indexes={indexes} offset={slash + 1} />
        )}
        {!hideDir && dir ? (
          <span className="ml-2 text-[11.5px] text-muted-foreground">
            {useSplit ? <MatchText text={dir} indexes={dirIndexes} /> : <MatchText text={dir} indexes={indexes} />}
          </span>
        ) : null}
      </span>
      {tag ? <span className="shrink-0 text-[10px] text-muted-foreground">{tag}</span> : null}
    </>
  );
}
