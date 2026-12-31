import { useMemo, useState } from "react";
import { ChevronRight, FileDiff } from "lucide-react";
import { toast } from "sonner";
import { WithTooltip } from "@/components/ui/tooltip";
import { useDiffHighlight } from "@/features/diff/useDiffHighlight";
import { changedWordsByRow } from "@/features/diff/wordDiff";
import { cn } from "@/lib/utils";
import { ChatDiffRow } from "./ChatDiffRow";
import type { ChatDiffFile } from "./chatDiff";
import { relativeTo } from "./toolInput";

// Lines drawn before the rest wait behind a button: a new file can be thousands.
const MAX_ROWS = 300;

/** One file of a change: a header with its counts, then its lines. */
export function ChatDiffFileView({
  file,
  path,
  cwd,
  numbered,
  onOpenDiff,
}: {
  file: ChatDiffFile;
  path?: string;
  cwd: string;
  numbered: boolean;
  onOpenDiff?: (path: string) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(true);
  const [showAll, setShowAll] = useState(false);
  const shown = useMemo(
    () => (showAll || file.lines.length <= MAX_ROWS ? file.lines : file.lines.slice(0, MAX_ROWS)),
    [file.lines, showAll]
  );
  const hidden = file.lines.length - shown.length;
  const colours = useDiffHighlight(path ?? "", shown, { enabled: open });
  const words = useMemo(() => changedWordsByRow(shown), [shown]);
  const width = useMemo(
    () => String(file.lines.reduce((max, l) => Math.max(max, l.oldNo ?? 0, l.newNo ?? 0), 0)).length,
    [file.lines]
  );
  const openDiff = (at: string) =>
    void onOpenDiff?.(at).then((opened) => !opened && toast.info("Git has no changes to this file now"));
  const shownPath = path ? relativeTo(cwd, path) : "";

  return (
    <div className="text-meta">
      <div className="flex items-center gap-1.5 px-2 py-1">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="focus-ring-inset rounded-sm flex min-w-0 flex-1 items-center gap-1.5 text-left text-muted-foreground transition-colors hover:text-foreground"
        >
          <ChevronRight className={cn("size-3 shrink-0 transition-transform", open && "rotate-90")} />
          <span className="min-w-0 truncate font-mono text-foreground/85">{shownPath || "Changes"}</span>
          <span className="shrink-0 font-mono tabular-nums">
            {file.additions > 0 ? <span className="text-status-success">+{file.additions}</span> : null}
            {file.deletions > 0 ? (
              <span className="ml-1.5 text-status-error">-{file.deletions}</span>
            ) : null}
          </span>
        </button>
        {path && onOpenDiff ? (
          <WithTooltip label="Open in diff viewer">
            <button
              type="button"
              aria-label="Open in diff viewer"
              onClick={() => openDiff(path)}
              className="focus-ring-inset flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-hover hover:text-foreground"
            >
              <FileDiff className="size-3" />
            </button>
          </WithTooltip>
        ) : null}
      </div>
      {open ? (
        <pre className="max-h-96 overflow-auto pb-1 font-mono text-meta leading-[1.5]">
          {shown.map((line, i) => (
            <ChatDiffRow key={i} line={line} numbered={numbered} width={width} words={words.get(i)} html={colours?.get(i)} />
          ))}
          {hidden > 0 ? (
            <button
              type="button"
              onClick={() => setShowAll(true)}
              className="focus-ring-inset rounded-sm sticky left-0 block px-3 py-1 font-sans text-xs text-muted-foreground transition-colors hover:text-foreground"
            >
              Show {hidden} more {hidden === 1 ? "line" : "lines"}
            </button>
          ) : null}
        </pre>
      ) : null}
    </div>
  );
}
