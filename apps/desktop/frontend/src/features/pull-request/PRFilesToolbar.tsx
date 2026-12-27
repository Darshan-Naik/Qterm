import { useState, type ReactNode } from "react";
import { ChevronsDownUp, ChevronsUpDown, Files, PanelLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { WithTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { PRReviewBox } from "./PRReviewBox";
import type { PRAct, PullRequestDetail } from "./types";

const ICON_BUTTON = "size-7 text-muted-foreground";

/** The bar over a pull request's files: getting around them, and the review. */
export function PRFilesToolbar({
  path,
  pr,
  busy,
  act,
  fileCount,
  viewedCount,
  anyExpanded,
  sidebarOpen,
  onToggleSidebar,
  onExpandAll,
  fileList,
}: {
  path: string;
  pr: PullRequestDetail;
  busy: boolean;
  act: PRAct;
  fileCount: number;
  viewedCount: number;
  anyExpanded: boolean;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  onExpandAll: (expanded: boolean) => void;
  /** The file list for where there is no room for it beside the diff. */
  fileList: (close: () => void) => ReactNode;
}) {
  const [filesOpen, setFilesOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const live = pr.state === "open" || pr.state === "draft";
  const expandLabel = anyExpanded ? "Collapse all" : "Expand all";
  const sidebarLabel = sidebarOpen ? "Hide file list" : "Show file list";

  return (
    <div className="flex h-9 shrink-0 items-center gap-1.5 border-b border-border/60 px-2 text-[11px] text-muted-foreground">
      <WithTooltip label={sidebarLabel}>
        <Button
          size="icon"
          variant="ghost"
          aria-label={sidebarLabel}
          aria-pressed={sidebarOpen}
          className={cn(ICON_BUTTON, "hidden @2xl:inline-flex", sidebarOpen && "bg-accent/70 text-foreground")}
          onClick={onToggleSidebar}
        >
          <PanelLeft className="size-3.5" />
        </Button>
      </WithTooltip>
      <Popover open={filesOpen} onOpenChange={setFilesOpen}>
        <PopoverTrigger asChild>
          <Button size="sm" variant="ghost" className={cn("h-7 px-2 text-[11px]", sidebarOpen && "@2xl:hidden")}>
            <Files className="size-3.5" />
            Files
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="flex h-[24rem] w-[22rem] flex-col">
          {fileList(() => setFilesOpen(false))}
        </PopoverContent>
      </Popover>
      <span className="min-w-0 truncate tabular-nums">
        {fileCount} file{fileCount === 1 ? "" : "s"} · <span className="text-emerald-500">+{pr.additions}</span>{" "}
        <span className="text-rose-500">−{pr.deletions}</span>
      </span>
      <span className="flex-1" />
      <span className="shrink-0 tabular-nums">
        {viewedCount} of {fileCount} viewed
      </span>
      <WithTooltip label={expandLabel}>
        <Button
          size="icon"
          variant="ghost"
          className={ICON_BUTTON}
          aria-label={expandLabel}
          onClick={() => onExpandAll(!anyExpanded)}
        >
          {anyExpanded ? <ChevronsDownUp className="size-3.5" /> : <ChevronsUpDown className="size-3.5" />}
        </Button>
      </WithTooltip>
      {live ? (
        <Popover open={reviewOpen} onOpenChange={setReviewOpen}>
          <PopoverTrigger asChild>
            <Button size="sm" className="h-7 px-2.5 text-[11px]">
              Review
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="p-3">
            <PRReviewBox
              path={path}
              pr={pr}
              busy={busy}
              act={act}
              autoFocus
              onDone={() => setReviewOpen(false)}
            />
          </PopoverContent>
        </Popover>
      ) : null}
    </div>
  );
}
