import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import {
  ArrowRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Loader2,
  PanelLeft,
  PanelLeftClose,
  RefreshCw,
  X,
} from "lucide-react";
import { ProjectDot } from "@/components/project";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import type { DiffFile } from "@/features/diff";
import { closeEditorOverlay, openDiffViewer, openFileViewer } from "@/features/files/open";
import { undockEditorOverlay } from "@/features/panels";
import { readDeviceFlag, writeDevice } from "@/lib/deviceStore";
import { MOTION_SPRING_PILL } from "@/lib/motion";
import { cn } from "@/lib/utils";
import type { GitReviewScopeInput } from "@/queries";
import { useUI } from "@/store/ui";
import { diffSignature } from "@/features/diff/diffSignature";
import {
  initialReviewScope,
  onReviewScopeRequest,
  rememberReviewScope,
  type ReviewScopeKind,
} from "./openReview";
import { ReviewBasePicker } from "./ReviewBasePicker";
import { ReviewCommitPicker } from "./ReviewCommitPicker";
import { ReviewFile } from "./ReviewFile";
import { ReviewFileSidebar } from "./ReviewFileSidebar";
import { ReviewNotesTray } from "./ReviewNotesTray";
import { ReviewPrButton } from "./ReviewPrButton";
import {
  addReviewNote,
  removeReviewNote,
  updateReviewNote,
  useReviewNotes,
  type ReviewNote,
  type ReviewNoteInput,
} from "./reviewNotes";
import { useReviewData } from "./useReviewData";
import { useViewedFiles } from "@/features/diff/useViewedFiles";

/** Cap heavy file mounts; grow on scroll so the first paint stays light. */
const REVIEW_MOUNT_BATCH = 12;
/** Files with more changed lines than this start folded. */
const LARGE_FILE_CHANGES = 800;

const SCOPES: [ReviewScopeKind, string][] = [
  ["uncommitted", "Uncommitted"],
  ["all", "Branch"],
  ["commit", "Commit"],
];

const EMPTY: Record<ReviewScopeKind, string> = {
  uncommitted: "Nothing uncommitted",
  all: "No changes on this branch",
  commit: "This commit changes no files",
};

const ICON_BUTTON = "size-7 text-muted-foreground";
const SIDEBAR_OPEN_KEY = "qterm.reviewSidebarOpen";

function loadSidebarOpen(): boolean {
  return readDeviceFlag(SIDEBAR_OPEN_KEY, true);
}

function saveSidebarOpen(open: boolean) {
  writeDevice(SIDEBAR_OPEN_KEY, String(open));
}

export function ChangesReviewPanel({
  projectId,
  repoPath,
  undocked = false,
}: {
  projectId: string;
  repoPath?: string;
  undocked?: boolean;
}) {
  const project = useUI((s) => s.projects.find((p) => p.id === projectId) ?? null);
  const path = repoPath || project?.path || "";
  const [kind, setKind] = useState<ReviewScopeKind>(() => initialReviewScope(path));
  const [base, setBase] = useState("");
  const [commitHash, setCommitHash] = useState("");
  const [folded, setFolded] = useState<Record<string, boolean>>({});
  const [activePath, setActivePath] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(loadSidebarOpen);
  const [mountLimit, setMountLimit] = useState(REVIEW_MOUNT_BATCH);
  const listRef = useRef<HTMLDivElement | null>(null);
  const notesScopeKey = path || projectId;
  const reviewNotes = useReviewNotes(notesScopeKey);
  const notesByFile = useMemo(() => {
    const map = new Map<string, ReviewNote[]>();
    for (const note of reviewNotes) {
      const list = map.get(note.path);
      if (list) list.push(note);
      else map.set(note.path, [note]);
    }
    return map;
  }, [reviewNotes]);
  const noteCounts = useMemo(() => new Map([...notesByFile].map(([p, list]) => [p, list.length])), [notesByFile]);

  const onEditNote = useCallback((id: string, text: string) => updateReviewNote(notesScopeKey, id, text), [notesScopeKey]);
  const onRemoveNote = useCallback((id: string) => removeReviewNote(notesScopeKey, id), [notesScopeKey]);

  const toggleSidebar = () => {
    setSidebarOpen((cur) => {
      const next = !cur;
      saveSidebarOpen(next);
      return next;
    });
  };

  const scope = useMemo<GitReviewScopeInput>(
    () =>
      kind === "commit"
        ? { kind, hash: commitHash }
        : kind === "all"
          ? { kind, base: base || undefined }
          : { kind },
    [kind, base, commitHash]
  );
  const review = useReviewData(path, scope);
  // The commit picker lists the branch's commits from the branch review.
  const branch = useReviewData(path, { kind: "all", base: base || undefined }, kind === "commit");
  const data = review.data;
  const files = data?.files ?? null;

  // Said back to the agent with each note, so it knows which change is meant.
  const context =
    kind === "commit"
      ? `commit ${commitHash.slice(0, 7)}`
      : kind === "uncommitted"
        ? "the uncommitted changes"
        : `the changes since ${data?.base ?? "the base branch"}`;
  const onAddNote = useCallback(
    (note: ReviewNoteInput) => {
      addReviewNote(notesScopeKey, { ...note, context });
    },
    [notesScopeKey, context],
  );

  useEffect(() => {
    setMountLimit(REVIEW_MOUNT_BATCH);
    setFolded({});
    setActivePath(null);
    listRef.current?.scrollTo({ top: 0 });
  }, [kind, base, commitHash, path]);

  useEffect(
    () =>
      onReviewScopeRequest((repo, next) => {
        if (repo === path) setKind(next);
      }),
    [path]
  );

  const pickScope = (next: ReviewScopeKind) => {
    setKind(next);
    rememberReviewScope(path, next);
  };

  const scopeId = kind === "commit" ? `commit:${commitHash}` : kind === "all" ? `all:${base}` : "uncommitted";
  const { viewed, setFileViewed } = useViewedFiles(`qterm.reviewViewed.${projectId}:${path}:${scopeId}`);

  const isViewed = useCallback((file: DiffFile) => viewed[file.path] === diffSignature(file), [viewed]);

  // Folded when the user folded it, else when it's ticked, else when it's big.
  const isExpanded = useCallback(
    (file: DiffFile) => {
      const choice = folded[file.path];
      if (choice !== undefined) return !choice;
      if (isViewed(file)) return false;
      return file.additions + file.deletions <= LARGE_FILE_CHANGES;
    },
    [folded, isViewed]
  );

  const byPath = useMemo(() => new Map((files ?? []).map((f) => [f.path, f])), [files]);
  // Row callbacks read the latest state through a ref so they stay stable
  // and folding one file doesn't re-render the others.
  const latest = useRef({ byPath, isExpanded, isViewed });
  latest.current = { byPath, isExpanded, isViewed };

  const onToggleExpanded = useCallback((p: string) => {
    const { byPath: map, isExpanded: expanded } = latest.current;
    const file = map.get(p);
    if (file) setFolded((cur) => ({ ...cur, [p]: expanded(file) }));
  }, []);

  const onToggleViewed = useCallback(
    (p: string) => {
      const { byPath: map, isViewed: seen } = latest.current;
      const file = map.get(p);
      if (!file) return;
      const next = !seen(file);
      setFileViewed(p, next ? diffSignature(file) : null);
      // Ticking folds the file; unticking opens it back up.
      setFolded((cur) => ({ ...cur, [p]: next }));
    },
    [setFileViewed]
  );

  const onOpenFile = useCallback(
    (p: string) => openFileViewer({ projectId, repoPath: path, path: p }),
    [projectId, path]
  );

  const onOpenDiff = useCallback(
    (file: DiffFile) =>
      openDiffViewer({
        projectId,
        repoPath: path,
        path: file.path,
        staged: false,
        oldPath: file.oldPath,
        commit: kind === "commit" ? commitHash : undefined,
        base: kind === "all" ? data?.base || undefined : kind === "uncommitted" ? "HEAD" : undefined,
      }),
    [projectId, path, kind, commitHash, data?.base]
  );

  const jumpTo = (p: string) => {
    setActivePath(p);
    setFolded((cur) => ({ ...cur, [p]: false }));
    const idx = files?.findIndex((f) => f.path === p) ?? -1;
    if (idx >= mountLimit) setMountLimit(idx + REVIEW_MOUNT_BATCH);
    requestAnimationFrame(() => {
      listRef.current?.querySelector(`[data-review-path="${CSS.escape(p)}"]`)?.scrollIntoView({ block: "start" });
    });
  };

  const totals = useMemo(() => {
    let additions = 0;
    let deletions = 0;
    for (const f of files ?? []) {
      additions += f.additions;
      deletions += f.deletions;
    }
    return { additions, deletions };
  }, [files]);

  const viewedCount = files?.filter(isViewed).length ?? 0;
  const anyExpanded = files?.some(isExpanded) ?? false;
  const setAllExpanded = (expanded: boolean) => {
    if (files) setFolded(Object.fromEntries(files.map((f) => [f.path, !expanded])));
  };
  const showSpinner = !files && !review.error && (kind !== "commit" || !!commitHash);

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col bg-background">
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-border/70 px-3 py-1.5">
        <WithTooltip label={sidebarOpen ? "Hide file sidebar" : "Show file sidebar"}>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label={sidebarOpen ? "Hide file sidebar" : "Show file sidebar"}
            aria-pressed={sidebarOpen}
            className={cn(ICON_BUTTON, sidebarOpen && "bg-accent/70 text-foreground")}
            onClick={toggleSidebar}
          >
            <PanelLeft className="size-3.5" />
          </Button>
        </WithTooltip>
        <div className="flex items-center gap-0.5 rounded-md border border-border/60 p-0.5">
          {SCOPES.map(([k, label]) => (
            <button
              key={k}
              type="button"
              aria-pressed={kind === k}
              className={cn(
                "relative cursor-pointer rounded px-2 py-0.5 text-[11px] transition-colors",
                kind === k ? "text-foreground" : "text-muted-foreground hover:text-foreground"
              )}
              onClick={() => pickScope(k)}
            >
              {kind === k ? (
                <motion.span
                  layoutId="review-scope-pill"
                  aria-hidden
                  transition={MOTION_SPRING_PILL}
                  className="pointer-events-none absolute inset-0 rounded bg-accent"
                />
              ) : null}
              <span className="relative z-[1]">{label}</span>
            </button>
          ))}
        </div>
        {kind === "all" ? (
          <>
            <ReviewBasePicker path={path} base={data?.base ?? (base || null)} onPick={setBase} />
            <ArrowRight className="size-3 shrink-0 text-muted-foreground" />
            <span className="max-w-[10rem] truncate text-[11px]">{data?.head ?? "HEAD"}</span>
          </>
        ) : kind === "commit" ? (
          <ReviewCommitPicker commits={branch.data?.commits ?? []} hash={commitHash} onPick={setCommitHash} />
        ) : (
          <span className="flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground">
            {project ? <ProjectDot color={project.color} /> : null}
            <span className="truncate">
              {project?.name || "Project"}
              {data?.head ? ` · ${data.head}` : ""}
            </span>
          </span>
        )}
        {files && files.length > 0 ? (
          <span className="shrink-0 text-[11px] tabular-nums">
            <span className="text-emerald-500">+{totals.additions}</span>
            <span className="pl-1 text-rose-500">−{totals.deletions}</span>
          </span>
        ) : null}
        <span className="flex-1" />
        {path ? <ReviewPrButton projectId={projectId} path={path} /> : null}
        <WithTooltip label={anyExpanded ? "Collapse all" : "Expand all"}>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className={ICON_BUTTON}
            aria-label={anyExpanded ? "Collapse all" : "Expand all"}
            onClick={() => setAllExpanded(!anyExpanded)}
          >
            {anyExpanded ? <ChevronsDownUp className="size-3.5" /> : <ChevronsUpDown className="size-3.5" />}
          </Button>
        </WithTooltip>
        <WithTooltip label="Refresh">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className={ICON_BUTTON}
            aria-label="Refresh changes"
            onClick={() => void review.refetch()}
          >
            <RefreshCw className={cn("size-3.5", review.fetching && files && "animate-spin")} />
          </Button>
        </WithTooltip>
        {!undocked ? (
          <>
            <WithTooltip label="Open in window">
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className={ICON_BUTTON}
                aria-label="Open review in window"
                onClick={() => void undockEditorOverlay()}
              >
                <PanelLeftClose className="size-3.5" />
              </Button>
            </WithTooltip>
            <WithTooltip label="Close (Esc)">
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className={ICON_BUTTON}
                aria-label="Close review"
                onClick={() => closeEditorOverlay()}
              >
                <X className="size-3.5" />
              </Button>
            </WithTooltip>
          </>
        ) : null}
      </div>

      {review.error && files ? (
        <div className="border-b border-border/60 px-3 py-1.5 text-[11px] text-destructive">{review.error}</div>
      ) : null}

      <div className="flex min-h-0 flex-1">
        {sidebarOpen ? (
          <ReviewFileSidebar
            files={files ?? []}
            activePath={activePath}
            viewedCount={viewedCount}
            isViewed={isViewed}
            noteCounts={noteCounts}
            onJump={jumpTo}
          />
        ) : null}
        <div
          ref={listRef}
          className="min-h-0 min-w-0 flex-1 overflow-y-auto"
          onScroll={(e) => {
            if (!files || mountLimit >= files.length) return;
            const el = e.currentTarget;
            if (el.scrollTop + el.clientHeight < el.scrollHeight - 400) return;
            setMountLimit((n) => Math.min(files.length, n + REVIEW_MOUNT_BATCH));
          }}
        >
          {review.error && !files ? (
            <p className="px-4 py-8 text-center text-[12px] text-destructive">{review.error}</p>
          ) : kind === "commit" && !commitHash ? (
            <p className="px-4 py-8 text-center text-[12px] text-muted-foreground">Pick a commit</p>
          ) : showSpinner ? (
            <div className="flex h-40 items-center justify-center gap-2 text-[12px] text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              Reading changes…
            </div>
          ) : files && files.length === 0 ? (
            <p className="px-4 py-8 text-center text-[12px] text-muted-foreground">{EMPTY[kind]}</p>
          ) : files ? (
            <>
              {!data?.fullContext ? (
                <p className="border-b border-border/40 px-3 py-1.5 text-[11px] text-muted-foreground">
                  Large change: only lines near each edit are shown
                </p>
              ) : null}
              {files.slice(0, mountLimit).map((file) => (
                <ReviewFile
                  key={file.path}
                  file={file}
                  expanded={isExpanded(file)}
                  viewed={isViewed(file)}
                  notes={notesByFile.get(file.path)}
                  onToggleExpanded={onToggleExpanded}
                  onToggleViewed={onToggleViewed}
                  onOpenFile={onOpenFile}
                  onOpenDiff={onOpenDiff}
                  onAddNote={onAddNote}
                  onEditNote={onEditNote}
                  onRemoveNote={onRemoveNote}
                />
              ))}
              {mountLimit < files.length ? (
                <p className="px-4 py-3 text-center text-[11px] text-muted-foreground">
                  Showing {mountLimit} of {files.length}
                </p>
              ) : null}
            </>
          ) : null}
        </div>
      </div>
      <ReviewNotesTray scopeKey={notesScopeKey} projectId={projectId} />
    </div>
  );
}
