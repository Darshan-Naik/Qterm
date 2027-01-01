import { lazy, Suspense, useMemo, useState } from "react";
import { AppWindow, Columns2, FileSymlink } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { diffScopeLabel } from "@/lib/panelTabs";
import { useUI } from "@/store/ui";
import { openFileViewer, patchTab } from "@/features/files/open";
import { addReviewNote, useReviewNotes } from "@/features/review/reviewNotes";
import { ReviewNotesTray } from "@/features/review/ReviewNotesTray";
import { ViewerToolbar } from "./ViewerToolbar";
// Monaco is heavy; it loads the first time a diff is opened.
const DiffView = lazy(() => import("./DiffView").then((m) => ({ default: m.DiffView })));

/** A file's diff: in a tab, or in a window of its own. */
export function DiffPanel({
  tabId,
  projectId,
  repoPath,
  path,
  staged,
  commit,
  oldPath,
  base,
  shown,
  isFront,
  onOpenWindow,
}: {
  tabId: string;
  projectId: string;
  repoPath?: string;
  path: string;
  staged: boolean;
  commit?: string;
  oldPath?: string;
  base?: string;
  /** False while another tab is in front of it. */
  shown?: boolean;
  /** Whether ⌘F is for this diff: other tabs may be open beside it. */
  isFront?: () => boolean;
  /** Moves it to a window of its own; absent where it already is. */
  onOpenWindow?: () => void;
}) {
  const storeProjectPath = useUI((s) => s.projects.find((p) => p.id === projectId)?.path ?? "");
  const effectivePath = repoPath || storeProjectPath;
  const notesScopeKey = effectivePath || projectId;
  const notes = useReviewNotes(notesScopeKey);
  const notedRanges = useMemo(
    () => notes.filter((n) => n.path === path),
    [notes, path],
  );
  const sideBySide = useUI((s) => s.tabStates[tabId]?.sideBySide) ?? window.innerWidth >= 900;
  const [deleted, setDeleted] = useState(false);
  return (
    <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col bg-background">
      <ViewerToolbar
        projectId={projectId}
        repoPath={repoPath}
        effectivePath={effectivePath}
        path={path}
        showHistory
      >
        <span className="rounded bg-muted px-1.5 py-0.5 text-micro font-medium text-muted-foreground">
          {diffScopeLabel({ staged, commit, base })}
        </span>
        {!deleted ? (
          <IconButton
            size="md"
            label="Open file"
            onClick={() => openFileViewer({ projectId, repoPath: effectivePath || undefined, path })}
          >
            <FileSymlink />
          </IconButton>
        ) : null}
        <IconButton
          size="md"
          label={sideBySide ? "One column" : "Side by side"}
          aria-pressed={sideBySide}
          active={sideBySide}
          onClick={() => patchTab(tabId, { sideBySide: !sideBySide })}
        >
          <Columns2 />
        </IconButton>
        {onOpenWindow ? (
          <IconButton size="md" label="Open in window" onClick={onOpenWindow}>
            <AppWindow />
          </IconButton>
        ) : null}
      </ViewerToolbar>
      <div className="min-h-0 flex-1">
        {effectivePath ? (
          <Suspense fallback={null}>
            <DiffView
              // A new file starts fresh rather than showing the last one.
              key={`${effectivePath}:${path}:${staged}:${commit ?? ""}:${base ?? ""}:${oldPath ?? ""}`}
              viewKey={tabId}
              projectPath={effectivePath}
              path={path}
              staged={staged}
              commit={commit}
              oldPath={oldPath}
              base={base}
              sideBySide={sideBySide}
              shown={shown}
              onDeleted={setDeleted}
              notedRanges={notedRanges}
              isFront={isFront}
              onAddNote={(note) => {
                addReviewNote(notesScopeKey, {
                  path,
                  line: note.line,
                  endLine: note.endLine,
                  side: note.side,
                  text: note.text,
                  codeSnippet: note.codeSnippet,
                  context: commit ? `commit ${commit.slice(0, 7)}` : staged ? "the staged changes" : undefined,
                });
              }}
            />
          </Suspense>
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
            Project not found
          </div>
        )}
      </div>
      <ReviewNotesTray scopeKey={notesScopeKey} projectId={projectId} />
    </div>
  );
}
