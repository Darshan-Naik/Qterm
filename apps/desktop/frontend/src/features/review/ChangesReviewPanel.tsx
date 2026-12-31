import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppWindow, ArrowRight, CircleAlert, Columns2, FileDiff, PanelLeft, RefreshCw, Search } from "lucide-react";
import { ProjectDot } from "@/components/project";
import { DelayedLoading } from "@/components/ui/delayed-loading";
import { EmptyState } from "@/components/ui/empty-state";
import { FindBar } from "@/components/ui/find-bar";
import { IconButton } from "@/components/ui/icon-button";
import { Segmented } from "@/components/ui/segmented";
import type { DiffFile } from "@/features/diff";
import { DiffCounts } from "@/features/diff/DiffCounts";
import { splitReview, wrapDiffLines } from "@/features/diff/diffPrefs";
import { ExpandAllButton } from "@/features/diff/ExpandAllButton";
import { FileJumpMenu } from "@/features/diff/FileJumpMenu";
import { useDiffFolds } from "@/features/diff/useDiffFolds";
import { WrapLinesButton } from "@/features/diff/WrapLinesButton";
import { openDiffViewer, openFileViewer } from "@/features/files/open";
import { useRoomFor } from "@/hooks/useRoomFor";
import { createDeviceFlag } from "@/lib/deviceFlag";
import { registerFindHandler } from "@/lib/findController";
import { glideToTop } from "@/lib/glideScroll";
import { cn } from "@/lib/utils";
import type { GitReviewScopeInput } from "@/queries";
import { useUI } from "@/store/ui";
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
import { NOTHING_IN_SCOPE, REVIEW_SCOPES } from "./reviewScopes";
import { useDiffFind } from "./useDiffFind";
import { useReviewData } from "./useReviewData";

/** Cap heavy file mounts; grow on scroll so the first paint stays light. */
const REVIEW_MOUNT_BATCH = 12;

/** Narrower than this, two versions side by side can't be read. */
const SPLIT_MIN_PX = 620;
/** Narrower than this, they need the file list's room too. */
const SPLIT_WITH_LIST_PX = 900;

const NO_FILES: DiffFile[] = [];
const NOTHING_UNFOLDED: ReadonlySet<number> = new Set();

const fileListShown = createDeviceFlag("qterm.reviewSidebarOpen", true);

const shortBranch = (ref: string | null | undefined) => (ref ?? "").replace(/^origin\//, "");

export function ChangesReviewPanel({
  projectId,
  repoPath,
  shown = true,
  isFront,
  onOpenWindow,
}: {
  projectId: string;
  repoPath?: string;
  /** False while another tab is in front of it: it stays as it was, without following changes. */
  shown?: boolean;
  /** Whether ⌘F is for this review: other tabs may be open beside it. */
  isFront?: () => boolean;
  /** Moves it to a window of its own; absent where it already is. */
  onOpenWindow?: () => void;
}) {
  const project = useUI((s) => s.projects.find((p) => p.id === projectId) ?? null);
  const path = repoPath || project?.path || "";
  const [kind, setKind] = useState<ReviewScopeKind>(() => initialReviewScope(path));
  const [base, setBase] = useState("");
  const [commitHash, setCommitHash] = useState("");
  const [activePath, setActivePath] = useState<string | null>(null);
  const listOpen = fileListShown.useValue();
  const wrap = wrapDiffLines.useValue();
  const splitWanted = splitReview.useValue();
  // Runs of unmodified lines opened up, by file.
  const [unfolded, setUnfolded] = useState<Readonly<Record<string, ReadonlySet<number>>>>({});
  const [mountLimit, setMountLimit] = useState(REVIEW_MOUNT_BATCH);
  const panelRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const split = useRoomFor(panelRef, SPLIT_MIN_PX) && splitWanted;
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

  const scope = useMemo<GitReviewScopeInput>(
    () =>
      kind === "commit"
        ? { kind, hash: commitHash }
        : kind === "all"
          ? { kind, base: base || undefined }
          : { kind },
    [kind, base, commitHash]
  );
  const review = useReviewData(path, scope, true, shown);
  // The commit picker lists the branch's commits from the branch review.
  const branch = useReviewData(path, { kind: "all", base: base || undefined }, kind === "commit", shown);
  const data = review.data;
  const files = data?.files ?? null;
  const scopeId = kind === "commit" ? `commit:${commitHash}` : kind === "all" ? `all:${base}` : "uncommitted";
  const { isViewed, isExpanded, toggleExpanded, toggleViewed, expand, setAllExpanded, reset, viewedCount, anyExpanded } =
    useDiffFolds(files, `qterm.reviewViewed.${projectId}:${path}:${scopeId}`);

  const find = useDiffFind({ files: files ?? NO_FILES, unfolded, root: listRef });
  const [findFocus, setFindFocus] = useState(0);
  const { show: showFind, currentPath: foundIn } = find;
  const openFind = useCallback(() => {
    showFind();
    setFindFocus((n) => n + 1);
  }, [showFind]);
  const isFrontRef = useRef(isFront);
  isFrontRef.current = isFront;
  useEffect(() => registerFindHandler("editor", openFind, () => isFrontRef.current?.() ?? true), [openFind]);

  // The match being looked at has to be on the page.
  const mountThrough = useCallback(
    (p: string) => {
      const at = files?.findIndex((f) => f.path === p) ?? -1;
      setMountLimit((n) => (at >= n ? at + REVIEW_MOUNT_BATCH : n));
    },
    [files]
  );
  useEffect(() => {
    if (foundIn) mountThrough(foundIn);
  }, [foundIn, mountThrough]);
  const closeFind = () => {
    // The file they ended up in stays open under them.
    if (foundIn) expand(foundIn);
    find.close();
  };

  const onUnfold = useCallback((p: string, id: number) => {
    setUnfolded((cur) => ({ ...cur, [p]: new Set(cur[p]).add(id) }));
  }, []);

  const toggleSplit = () => {
    splitReview.toggle();
    if (!splitWanted && (panelRef.current?.clientWidth ?? 0) < SPLIT_WITH_LIST_PX) fileListShown.set(false);
  };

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
    reset();
    setUnfolded({});
    setActivePath(null);
    listRef.current?.scrollTo({ top: 0 });
  }, [kind, base, commitHash, path, reset]);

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
    expand(p);
    mountThrough(p);
    requestAnimationFrame(() => {
      const list = listRef.current;
      const file = list?.querySelector<HTMLElement>(`[data-review-path="${CSS.escape(p)}"]`);
      if (list && file) glideToTop(list, file);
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

  // A branch compared with itself: what differs is what isn't committed.
  const head = data?.head && shortBranch(data.base) === data.head ? "Working tree" : (data?.head ?? "HEAD");
  const fileList = (onJump: (file: string) => void, className?: string) => (
    <ReviewFileSidebar
      files={files ?? NO_FILES}
      activePath={activePath}
      viewedCount={viewedCount}
      isViewed={isViewed}
      noteCounts={noteCounts}
      onJump={onJump}
      className={className}
    />
  );
  const retry = [{ id: "retry", label: "Try again", onClick: () => void review.refetch(), primary: true }];

  let body: ReactNode = null;
  if (review.error && !files) {
    body = <EmptyState icon={CircleAlert} title="Couldn’t load the changes" description={review.error} actions={retry} />;
  } else if (kind === "commit" && !commitHash) {
    body = <EmptyState icon={FileDiff} title="Pick a commit" />;
  } else if (!files) {
    body = <DelayedLoading label="Reading changes…" />;
  } else if (files.length === 0) {
    body = <EmptyState icon={FileDiff} title={NOTHING_IN_SCOPE[kind]} />;
  } else {
    body = (
      <>
        {!data?.fullContext ? (
          <p className="border-b border-border/40 px-3 py-1.5 text-meta text-muted-foreground">
            Large change: only lines near each edit are shown
          </p>
        ) : null}
        {files.slice(0, mountLimit).map((file) => (
          <ReviewFile
            key={file.path}
            file={file}
            expanded={isExpanded(file) || file.path === foundIn}
            viewed={isViewed(file)}
            wrap={wrap}
            split={split}
            unfolded={unfolded[file.path] ?? NOTHING_UNFOLDED}
            notes={notesByFile.get(file.path)}
            onUnfold={onUnfold}
            onToggleExpanded={toggleExpanded}
            onToggleViewed={toggleViewed}
            onOpenFile={onOpenFile}
            onOpenDiff={onOpenDiff}
            onAddNote={onAddNote}
            onEditNote={onEditNote}
            onRemoveNote={onRemoveNote}
          />
        ))}
        {mountLimit < files.length ? (
          <p className="px-4 py-3 text-center text-meta text-muted-foreground">
            Showing {mountLimit} of {files.length}
          </p>
        ) : null}
      </>
    );
  }

  return (
    <div ref={panelRef} className="@container flex h-full min-h-0 min-w-0 flex-1 flex-col bg-background">
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-border/60 px-2 py-1.5">
        <IconButton
          size="md"
          label={listOpen ? "Hide file list" : "Show file list"}
          aria-pressed={listOpen}
          active={listOpen}
          className="hidden @2xl:inline-flex"
          onClick={fileListShown.toggle}
        >
          <PanelLeft />
        </IconButton>
        <FileJumpMenu className={cn(listOpen && "@2xl:hidden")}>
          {(close) =>
            fileList((file) => {
              close();
              jumpTo(file);
            }, "min-h-0 w-full flex-1 border-r-0")
          }
        </FileJumpMenu>
        <Segmented label="What to review" options={REVIEW_SCOPES} value={kind} onChange={pickScope} />
        {project ? <ProjectDot color={project.color} /> : null}
        {kind === "all" ? (
          <>
            <ReviewBasePicker path={path} base={data?.base ?? (base || null)} onPick={setBase} />
            <ArrowRight className="size-3 shrink-0 text-muted-foreground" />
            <span className="max-w-[10rem] truncate text-meta" title={head}>
              {head}
            </span>
          </>
        ) : kind === "commit" ? (
          <ReviewCommitPicker commits={branch.data?.commits ?? []} hash={commitHash} onPick={setCommitHash} />
        ) : (
          <span className="min-w-0 truncate text-meta text-muted-foreground">
            {project?.name || "Project"}
            {data?.head ? ` · ${data.head}` : ""}
          </span>
        )}
        <DiffCounts {...totals} />
        <span className="flex-1" />
        {path ? <ReviewPrButton projectId={projectId} path={path} /> : null}
        {files?.length ? (
          <IconButton size="md" label="Find in the diff (⌘F)" active={find.open} onClick={openFind}>
            <Search />
          </IconButton>
        ) : null}
        <IconButton
          size="md"
          label={splitWanted ? "One column" : "Side by side"}
          aria-pressed={splitWanted}
          active={splitWanted}
          className="hidden @min-[620px]:inline-flex"
          onClick={toggleSplit}
        >
          <Columns2 />
        </IconButton>
        <WrapLinesButton />
        <ExpandAllButton anyExpanded={anyExpanded} onExpandAll={setAllExpanded} />
        <IconButton size="md" label="Refresh" onClick={() => void review.refetch()}>
          <RefreshCw className={cn(review.fetching && files && "animate-spin")} />
        </IconButton>
        {onOpenWindow ? (
          <IconButton size="md" label="Open in window" onClick={onOpenWindow}>
            <AppWindow />
          </IconButton>
        ) : null}
      </div>

      {review.error && files ? (
        <div className="border-b border-border/60 px-3 py-1.5 text-meta text-destructive">{review.error}</div>
      ) : null}

      <div className="flex min-h-0 flex-1">
        {listOpen ? fileList(jumpTo, "hidden @2xl:flex") : null}
        <div className="relative flex min-w-0 flex-1 flex-col">
          {find.open ? (
            <FindBar
              placeholder="Find in the diff"
              query={find.query}
              current={find.current}
              count={find.count}
              capped={find.capped}
              focusToken={findFocus}
              onQuery={find.search}
              onStep={find.step}
              onClose={closeFind}
            />
          ) : null}
          <div
            ref={listRef}
            tabIndex={-1}
            data-tab-focus=""
            className="min-h-0 flex-1 overflow-y-auto outline-none"
            onScroll={(e) => {
              if (!files || mountLimit >= files.length) return;
              const el = e.currentTarget;
              if (el.scrollTop + el.clientHeight < el.scrollHeight - 400) return;
              setMountLimit((n) => Math.min(files.length, n + REVIEW_MOUNT_BATCH));
            }}
          >
            {body}
          </div>
        </div>
      </div>
      <ReviewNotesTray scopeKey={notesScopeKey} projectId={projectId} />
    </div>
  );
}
