import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { gitStatusLook } from "@/features/git/types";
import { CHEVRON_TURN } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { DiffCounts } from "./DiffCounts";
import { headerTexts } from "./headerTexts";
import type { DiffFile, DiffFileStatus } from "./parseDiff";
import { ViewedButton } from "./ViewedButton";

/** What is worth a word: a file that was only changed goes without. */
const STATUS_LETTER: Partial<Record<DiffFileStatus, string>> = { added: "A", deleted: "D", renamed: "R" };

/** The bar over a file's diff, where many files are listed: fold, name, counts, viewed. */
export function DiffFileHeader({
  file,
  expanded,
  viewed,
  onToggleExpanded,
  onToggleViewed,
  badges,
  actions,
  className,
}: {
  file: DiffFile;
  expanded: boolean;
  viewed: boolean;
  onToggleExpanded: (path: string) => void;
  onToggleViewed: (path: string) => void;
  /** Said before the counts. */
  badges?: ReactNode;
  /** Buttons after them. */
  actions?: ReactNode;
  className?: string;
}) {
  const [name, place] = headerTexts(file);
  const letter = STATUS_LETTER[file.status];
  const status = letter ? gitStatusLook(letter) : null;
  return (
    <div className={cn("flex h-[34px] items-center gap-1.5 border-b border-border/60 bg-background px-2", className)}>
      <button
        type="button"
        aria-expanded={expanded}
        title={file.oldPath ? `${file.oldPath} → ${file.path}` : file.path}
        className="flex min-w-0 flex-1 items-center gap-1.5 rounded text-left text-xs focus-ring"
        onClick={() => onToggleExpanded(file.path)}
      >
        <ChevronRight className={cn("size-3.5 shrink-0 text-muted-foreground", CHEVRON_TURN, expanded && "rotate-90")} />
        <span data-find-text="" className={cn("min-w-0 truncate font-medium", viewed && "text-muted-foreground")}>
          {name}
        </span>
        {place ? (
          <span data-find-text="" className="min-w-0 truncate text-meta text-muted-foreground [flex-shrink:9999]">
            {place}
          </span>
        ) : null}
        {status ? <span className={cn("shrink-0 text-meta font-medium", status.tone)}>{status.word}</span> : null}
      </button>
      {badges}
      <DiffCounts additions={file.additions} deletions={file.deletions} />
      {actions}
      <ViewedButton viewed={viewed} onToggle={() => onToggleViewed(file.path)} />
    </div>
  );
}
