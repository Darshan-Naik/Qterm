import { lazy, Suspense, useMemo, useState } from "react";
import { Columns2, FileSymlink, PanelLeftClose, Rows2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import { useUI } from "@/store/ui";
import { closeEditorOverlay, openFileViewer } from "@/features/files/open";
import { undockEditorOverlay } from "@/features/panels";
import { addReviewNote, useReviewNotes } from "@/features/review/reviewNotes";
import { ReviewNotesTray } from "@/features/review/ReviewNotesTray";
// Monaco is heavy; it loads the first time a diff is opened.
const DiffView = lazy(() => import("./DiffView").then((m) => ({ default: m.DiffView })));

export function DiffViewerOverlay({
  projectId,
  repoPath,
  path,
  staged,
  commit,
  oldPath,
  base,
  undocked = false,
}: {
  projectId: string;
  repoPath?: string;
  path: string;
  staged: boolean;
  commit?: string;
  oldPath?: string;
  base?: string;
  undocked?: boolean;
}) {
  const storeProjectPath = useUI((s) => s.projects.find((p) => p.id === projectId)?.path ?? "");
  const effectivePath = repoPath || storeProjectPath;
  const notesScopeKey = effectivePath || projectId;
  const notes = useReviewNotes(notesScopeKey);
  const notedRanges = useMemo(
    () => notes.filter((n) => n.path === path),
    [notes, path],
  );
  const [sideBySide, setSideBySide] = useState(
    () => typeof window === "undefined" || window.innerWidth >= 900,
  );
  const name = path.split("/").pop() || path;
  const scopeLabel = commit
    ? `Commit ${commit.slice(0, 7)}`
    : base === "HEAD"
      ? "Uncommitted"
      : base
        ? `vs ${base.replace(/^origin\//, "")}`
        : staged
          ? "Staged"
          : "Working tree";

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col bg-background">
      <div className="flex shrink-0 items-center gap-2 border-b border-border/70 px-3 py-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium">{name}</p>
          <p className="truncate text-[11px] text-muted-foreground">
            {scopeLabel}
            {" · "}
            {path}
          </p>
        </div>
        <WithTooltip label="Open file">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-7 text-muted-foreground"
            aria-label="Open file"
            onClick={() =>
              openFileViewer({
                projectId,
                repoPath: effectivePath || undefined,
                path,
              })
            }
          >
            <FileSymlink className="size-3.5" />
          </Button>
        </WithTooltip>
        <WithTooltip label={sideBySide ? "Switch to inline diff" : "Switch to side-by-side diff"}>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 gap-1.5 px-2 text-[11px] text-muted-foreground"
            onClick={() => setSideBySide((v) => !v)}
          >
            {sideBySide ? <Rows2 className="size-3.5" /> : <Columns2 className="size-3.5" />}
            <span>{sideBySide ? "Inline" : "Split"}</span>
          </Button>
        </WithTooltip>
        {!undocked ? (
          <>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-7"
              title="Open in window"
              aria-label="Open diff in window"
              onClick={() => void undockEditorOverlay()}
            >
              <PanelLeftClose className="size-3.5" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-7"
              title="Close (Esc)"
              aria-label="Close diff viewer"
              onClick={() => closeEditorOverlay()}
            >
              <X className="size-3.5" />
            </Button>
          </>
        ) : null}
      </div>
      <div className="min-h-0 flex-1">
        {effectivePath ? (
          <Suspense fallback={null}>
            <DiffView
              // A new file starts fresh rather than showing the last one.
              key={`${effectivePath}:${path}:${staged}:${commit ?? ""}:${base ?? ""}:${oldPath ?? ""}`}
              projectPath={effectivePath}
              path={path}
              staged={staged}
              commit={commit}
              oldPath={oldPath}
              base={base}
              sideBySide={sideBySide}
              notedRanges={notedRanges}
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
          <div className="flex h-full items-center justify-center text-[12px] text-muted-foreground">
            Project not found
          </div>
        )}
      </div>
      <ReviewNotesTray scopeKey={notesScopeKey} projectId={projectId} />
    </div>
  );
}
