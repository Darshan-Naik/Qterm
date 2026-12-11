import { useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";
import { DiffRow, type DiffFile } from "@/features/diff";
import { cn } from "@/lib/utils";

const STATUS_TAG: Partial<Record<DiffFile["status"], string>> = {
  added: "Added",
  deleted: "Deleted",
  renamed: "Renamed",
};

const LARGE_FILE_CHANGES = 800;

export function ReviewFile({
  file,
  folded: foldedProp,
  onToggleFold,
  fileRef,
}: {
  file: DiffFile;
  folded?: boolean;
  onToggleFold?: () => void;
  fileRef?: (el: HTMLDivElement | null) => void;
}) {
  const defaultFolded = file.additions + file.deletions > LARGE_FILE_CHANGES;
  const [localFolded, setLocalFolded] = useState(defaultFolded);
  const folded = foldedProp ?? localFolded;
  const toggle = onToggleFold ?? (() => setLocalFolded((v) => !v));

  const hunks = useMemo(() => {
    const groups: { header: string | null; lines: DiffFile["lines"] }[] = [];
    let current: { header: string | null; lines: DiffFile["lines"] } = {
      header: null,
      lines: [],
    };
    for (const line of file.lines) {
      if (line.kind === "hunk") {
        if (current.lines.length || current.header) groups.push(current);
        current = { header: line.text, lines: [line] };
      } else {
        current.lines.push(line);
      }
    }
    if (current.lines.length || current.header) groups.push(current);
    return groups;
  }, [file.lines]);

  const name = file.path.split("/").pop() || file.path;
  const dir = file.path.includes("/") ? file.path.slice(0, file.path.lastIndexOf("/")) : "";

  return (
    <div ref={fileRef} data-review-path={file.path} className="border-b border-border/60">
      <button
        type="button"
        className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-accent/40"
        onClick={toggle}
      >
        <ChevronRight className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform", !folded && "rotate-90")} />
        <span className="min-w-0 flex-1 truncate text-[12px]">
          <span className="font-medium">{name}</span>
          {dir ? <span className="text-muted-foreground"> {dir}</span> : null}
        </span>
        {STATUS_TAG[file.status] ? (
          <span className="shrink-0 text-[10px] uppercase tracking-wide text-muted-foreground">
            {STATUS_TAG[file.status]}
          </span>
        ) : null}
        {file.additions > 0 ? (
          <span className="shrink-0 text-[11px] tabular-nums text-emerald-500">+{file.additions}</span>
        ) : null}
        {file.deletions > 0 ? (
          <span className="shrink-0 text-[11px] tabular-nums text-rose-500">−{file.deletions}</span>
        ) : null}
      </button>
      {!folded ? (
        file.binary ? (
          <p className="px-3 pb-3 text-[11px] text-muted-foreground">Binary files differ</p>
        ) : (
          <div className="overflow-x-auto pb-2">
            {hunks.map((hunk, i) => (
              <div key={`${file.path}:${i}`}>
                {hunk.lines.map((line, j) => (
                  <DiffRow key={`${i}:${j}:${line.kind}:${line.oldNo}:${line.newNo}`} line={line} />
                ))}
              </div>
            ))}
          </div>
        )
      ) : null}
    </div>
  );
}
