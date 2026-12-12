import { getFileIcon } from "@/features/files";
import { cn } from "@/lib/utils";
import { MatchText } from "./MatchText";

/** A file in quick open: its name, then the folder it is in, matched letters marked. */
export function FileResultRow({ path, indexes }: { path: string; indexes?: readonly number[] }) {
  const slash = path.lastIndexOf("/");
  const base = path.slice(slash + 1);
  const dir = slash >= 0 ? path.slice(0, slash) : "";
  const { Icon, className } = getFileIcon(path);
  return (
    <>
      <Icon className={cn("size-4 shrink-0", className)} />
      <span className="min-w-0 flex-1 truncate">
        <MatchText text={base} indexes={indexes} offset={slash + 1} />
        {dir ? (
          <span className="ml-2 text-[11.5px] text-muted-foreground">
            <MatchText text={dir} indexes={indexes} />
          </span>
        ) : null}
      </span>
    </>
  );
}
