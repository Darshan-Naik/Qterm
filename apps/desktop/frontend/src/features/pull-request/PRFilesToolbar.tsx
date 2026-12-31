import { useState, type ReactNode } from "react";
import { PanelLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DiffCounts } from "@/features/diff/DiffCounts";
import { ExpandAllButton } from "@/features/diff/ExpandAllButton";
import { FileJumpMenu } from "@/features/diff/FileJumpMenu";
import { WrapLinesButton } from "@/features/diff/WrapLinesButton";
import { cn } from "@/lib/utils";
import { PRReviewBox } from "./PRReviewBox";
import type { PRAct, PullRequestDetail } from "./types";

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
  const [reviewOpen, setReviewOpen] = useState(false);
  const live = pr.state === "open" || pr.state === "draft";

  return (
    <div className="flex h-9 shrink-0 items-center gap-1.5 border-b border-border/60 px-2 text-meta text-muted-foreground">
      <IconButton
        size="md"
        label={sidebarOpen ? "Hide file list" : "Show file list"}
        aria-pressed={sidebarOpen}
        active={sidebarOpen}
        className="hidden @2xl:inline-flex"
        onClick={onToggleSidebar}
      >
        <PanelLeft />
      </IconButton>
      <FileJumpMenu className={cn(sidebarOpen && "@2xl:hidden")}>{fileList}</FileJumpMenu>
      <span className="min-w-0 truncate tabular-nums">
        {fileCount} file{fileCount === 1 ? "" : "s"}
      </span>
      <DiffCounts additions={pr.additions} deletions={pr.deletions} />
      <span className="flex-1" />
      <span className="shrink-0 tabular-nums">
        {viewedCount} of {fileCount} viewed
      </span>
      <WrapLinesButton />
      <ExpandAllButton anyExpanded={anyExpanded} onExpandAll={onExpandAll} />
      {live ? (
        <Popover open={reviewOpen} onOpenChange={setReviewOpen}>
          <PopoverTrigger asChild>
            <Button size="sm">
              Review
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="overflow-y-auto overscroll-contain p-3">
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
