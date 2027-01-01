import { useMemo, useRef, useState } from "react";
import { FileDiff, List, ListTree, Search, X } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { confirm } from "@/lib/confirm";
import { fuzzyFilter } from "@/lib/fuzzy";
import { useTransitionedList, ViewTransitionScope } from "@/lib/viewTransition";
import { discardPrompt } from "./discardPrompt";
import { GitFileGroup } from "./GitFileGroup";
import type { GitHeaderAction } from "./GitFileGroupHeader";
import type { GitFile } from "./types";
import {
  gitFilesSignature,
  loadGitFilesViewMode,
  saveGitFilesViewMode,
  type GitFilesViewMode,
} from "./viewMode";

export function GitFileList({
  files,
  busy,
  onStage,
  onUnstage,
  onStageAll,
  onUnstageAll,
  onDiscard,
  onDiscardAll,
  onReview,
  onOpenFile,
  onOpenSourceFile,
}: {
  files: GitFile[];
  busy: string | null;
  onStage: (files: GitFile[], busyId?: string) => void;
  onUnstage: (files: GitFile[], busyId?: string) => void;
  onStageAll: () => void;
  onUnstageAll: () => void;
  /** staged: the rows are in the Staged list, so the whole change goes. */
  onDiscard: (files: GitFile[], staged: boolean, busyId?: string) => void;
  onDiscardAll: () => void;
  onReview: () => void;
  onOpenFile: (file: GitFile, staged: boolean, keep: boolean) => void;
  onOpenSourceFile: (file: GitFile) => void;
}) {
  const [mode, setMode] = useState<GitFilesViewMode>(loadGitFilesViewMode);
  const [filter, setFilter] = useState("");
  const [filtering, setFiltering] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  // Staging, unstaging, files arriving or going: the rows glide to their new
  // section. Not while filtering, where every keystroke reshuffles.
  const signature = useMemo(() => gitFilesSignature(files), [files]);
  const listed = useTransitionedList(files, signature, !filter.trim(), scrollRef);
  const shown = useMemo(() => fuzzyFilter(filter, listed, (f) => f.path), [filter, listed]);
  const staged = useMemo(() => shown.filter((f) => f.staged), [shown]);
  const unstaged = useMemo(() => shown.filter((f) => f.unstaged), [shown]);

  if (files.length === 0) return null;

  const split = staged.length > 0 && unstaged.length > 0;
  const changeFiles = split ? unstaged : shown;
  const changeAction: "stage" | "unstage" = unstaged.length > 0 || split ? "stage" : "unstage";
  const changeLabel = changeAction === "stage" ? "Changes" : "Staged";
  const filtered = !!filter.trim();

  const toggleMode = () => {
    const next = mode === "tree" ? "flat" : "tree";
    setMode(next);
    saveGitFilesViewMode(next);
  };

  const discard = async (list: GitFile[], fromStaged: boolean, what: string, busyId?: string) => {
    if (list.length === 0) return;
    const ok = await confirm({ ...discardPrompt(list, fromStaged, what), destructive: true });
    if (ok) onDiscard(list, fromStaged, busyId);
  };

  const discardAll = async () => {
    const ok = await confirm({
      title: "Discard all changes?",
      description: "Unstaged and untracked files will be restored or deleted. This can’t be undone.",
      confirmLabel: "Discard all",
      destructive: true,
    });
    if (ok) onDiscardAll();
  };

  // With a filter on, "all" means the files shown.
  const stageShown = () => (filtered ? onStage(changeFiles) : onStageAll());
  const unstageShown = (list: GitFile[]) => (filtered ? onUnstage(list) : onUnstageAll());
  const changeActions: GitHeaderAction[] =
    changeAction === "stage"
      ? [
          {
            id: filtered ? "discard-paths" : "discard-all",
            label: "Discard all",
            danger: true,
            onClick: () =>
              void (filtered
                ? discard(changeFiles, false, `${changeFiles.length} files`)
                : discardAll()),
          },
          { id: filtered ? "stage-paths" : "stage-all", label: "Stage all", onClick: stageShown },
        ]
      : [{ id: filtered ? "unstage-paths" : "unstage-all", label: "Unstage all", onClick: () => unstageShown(changeFiles) }];

  return (
    <div className="flex min-h-0 min-w-0 flex-auto flex-col">
      <div className="flex shrink-0 items-center gap-1 bg-sidebar px-2 pt-1" data-vt-cover="git-bar">
        {filtering ? (
          <div className="flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded-md bg-secondary/70 px-2">
            <Search className="size-3 shrink-0 text-muted-foreground" />
            <input
              autoFocus
              data-tool-search=""
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  e.stopPropagation();
                  setFilter("");
                  setFiltering(false);
                }
              }}
              placeholder="Filter changes"
              aria-label="Filter changes"
              className="min-w-0 flex-1 bg-transparent text-xs outline-none placeholder:text-muted-foreground"
            />
            <IconButton
              label="Clear filter"
              onClick={() => {
                setFilter("");
                setFiltering(false);
              }}
            >
              <X />
            </IconButton>
          </div>
        ) : (
          <>
            <span className="flex-1" />
            <IconButton label="Filter changes" data-tool-search="" onClick={() => setFiltering(true)}>
              <Search />
            </IconButton>
          </>
        )}
        <IconButton label={mode === "tree" ? "Show as list" : "Show as tree"} onClick={toggleMode}>
          {mode === "tree" ? <List /> : <ListTree />}
        </IconButton>
        <IconButton label="Review changes" onClick={onReview}>
          <FileDiff />
        </IconButton>
      </div>
      <ViewTransitionScope.Provider value={scrollRef}>
        <div ref={scrollRef} className="min-h-0 min-w-0 flex-auto overflow-y-auto">
          {shown.length === 0 ? (
            <p className="px-3 py-3 text-xs text-muted-foreground">No matching changes</p>
          ) : (
            <>
              <GitFileGroup
                label={changeLabel}
                files={changeFiles}
                mode={mode}
                action={changeAction}
                busy={busy}
                actions={changeActions}
                onToggle={(list, busyId) =>
                  changeAction === "stage" ? onStage(list, busyId) : onUnstage(list, busyId)
                }
                onDiscard={(list, what, busyId) => void discard(list, changeAction === "unstage", what, busyId)}
                onOpenFile={(file, keep) => onOpenFile(file, changeAction === "unstage", keep)}
                onOpenSourceFile={onOpenSourceFile}
              />
              {split ? (
                <GitFileGroup
                  label="Staged"
                  files={staged}
                  mode={mode}
                  action="unstage"
                  busy={busy}
                  actions={[
                    {
                      id: filtered ? "unstage-paths" : "unstage-all",
                      label: "Unstage all",
                      onClick: () => unstageShown(staged),
                    },
                  ]}
                  onToggle={(list, busyId) => onUnstage(list, busyId)}
                  onDiscard={(list, what, busyId) => void discard(list, true, what, busyId)}
                  onOpenFile={(file, keep) => onOpenFile(file, true, keep)}
                  onOpenSourceFile={onOpenSourceFile}
                />
              ) : null}
            </>
          )}
        </div>
      </ViewTransitionScope.Provider>
    </div>
  );
}
