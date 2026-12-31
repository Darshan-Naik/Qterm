import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { defaultRangeExtractor, useVirtualizer, type Range } from "@tanstack/react-virtual";
import { CircleAlert, FileDiff } from "lucide-react";
import { DelayedLoading } from "@/components/ui/delayed-loading";
import { EmptyState } from "@/components/ui/empty-state";
import { DiffRow, type DiffFile } from "@/features/diff";
import { rowWidth } from "@/features/diff/DiffScroller";
import { wrapDiffLines } from "@/features/diff/diffPrefs";
import { longestLine, ROW_HEIGHT } from "@/features/diff/rowLook";
import { UnderRow } from "@/features/diff/UnderRow";
import { useDiffFolds } from "@/features/diff/useDiffFolds";
import { useDiffHighlights } from "@/features/diff/useDiffHighlights";
import { openDiffViewer } from "@/features/files/open";
import { ReviewFileSidebar } from "@/features/review/ReviewFileSidebar";
import { createDeviceFlag } from "@/lib/deviceFlag";
import { cn } from "@/lib/utils";
import { useGitRangeBase } from "@/queries";
import { CommentPullRequestLine } from "../../../wailsjs/go/main/App";
import { buildDiffRows, fileAtRow } from "./diffRows";
import { anchorOf, placeThreads } from "./diffThreads";
import { PRDiffFileHeader, type PRFileThreads } from "./PRDiffFileHeader";
import { PRFilesToolbar } from "./PRFilesToolbar";
import { PRLineComment, type PRLineAnchor } from "./PRLineComment";
import { PRThread } from "./PRThread";
import { usePullRequestDiff } from "./queries";
import { usePRThreadQueue } from "./threadQueue";
import { errorText, type PRAct, type PullRequestDetail, type PullRequestThread } from "./types";

const HEADER_HEIGHT = 34;
const THREAD_HEIGHT = 140;
/** Find searches what is on the page, so everything is put there while it's open, up to a sane size. */
const SHOW_ALL_MAX_ROWS = 15_000;

const fileListShown = createDeviceFlag("qterm.prFileListOpen", true);

type Placed = { after: Map<number, PullRequestThread[]>; unplaced: PullRequestThread[] };
type Draft = PRLineAnchor & { file: string };

/** A file to go to; asking for the same one again needs a new token. */
export type PRFileFocus = { path: string; token: number };

/**
 * Every file a pull request changes, in one scroll, with its conversations at
 * their lines. The rows of all files share one virtual list, so a huge pull
 * request opens and scrolls like a small one.
 */
export function PRFiles({
  projectId,
  path,
  pr,
  busy,
  act,
  focus,
  showAll = false,
}: {
  projectId: string;
  path: string;
  pr: PullRequestDetail;
  busy: boolean;
  act: PRAct;
  focus: PRFileFocus | null;
  /** Put every row on the page, for find. */
  showAll?: boolean;
}) {
  const { files: byPath, error } = usePullRequestDiff(path, pr.number, pr.headOid);
  const rangeBase = useGitRangeBase(path, pr.baseOid, pr.headOid);
  const files = useMemo(() => (byPath ? [...byPath.values()] : null), [byPath]);
  // A tick is for the diff that was looked at, as in the changes review.
  const folds = useDiffFolds(files, `qterm.prViewed.${pr.url}`);
  const { isExpanded, isViewed, expand } = folds;
  const listOpen = fileListShown.useValue();
  const wrap = wrapDiffLines.useValue();
  const { queuedIds } = usePRThreadQueue();
  const [draft, setDraft] = useState<Draft | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const placed = useMemo(() => {
    const out = new Map<string, Placed>();
    const threads = new Map<string, PullRequestThread[]>();
    for (const t of pr.threads) threads.set(t.path, [...(threads.get(t.path) ?? []), t]);
    for (const [file, own] of threads) out.set(file, placeThreads(byPath?.get(file)?.lines ?? [], own));
    return out;
  }, [pr.threads, byPath]);

  const { counts, openCounts } = useMemo(() => {
    const counts = new Map<string, PRFileThreads>();
    const openCounts = new Map<string, number>();
    for (const t of pr.threads) {
      const cur = counts.get(t.path) ?? { total: 0, open: 0, queued: 0 };
      cur.total++;
      if (!t.resolved) cur.open++;
      if (queuedIds.has(t.id)) cur.queued++;
      counts.set(t.path, cur);
      if (cur.open) openCounts.set(t.path, cur.open);
    }
    return { counts, openCounts };
  }, [pr.threads, queuedIds]);

  const { rows, starts } = useMemo(
    () => buildDiffRows(files ?? [], isExpanded, (file) => !!placed.get(file)?.unplaced.length),
    [files, isExpanded, placed]
  );

  const draftOpen = useCallback(
    (file: DiffFile, line: number) => {
      if (draft?.file !== file.path) return false;
      const at = anchorOf(file.lines[line]);
      return at?.line === draft.line && at.side === draft.side;
    },
    [draft]
  );

  const threadsAt = (row: number): PullRequestThread[] | undefined => {
    const r = rows[row];
    return r?.kind === "line" ? placed.get(files![r.file].path)?.after.get(r.line) : undefined;
  };

  // Conversations and a comment being written stay on the page once seen: a
  // half-typed edit or an opened thread would go with a row scrolled away.
  const seen = useRef(new Set<string>());
  const keptRows = useMemo(() => {
    const out: number[] = [];
    rows.forEach((row, i) => {
      if (row.kind === "file" || row.kind === "note") return;
      const file = files![row.file];
      const kept =
        row.kind === "moved" || placed.get(file.path)?.after.has(row.line) || draftOpen(file, row.line);
      if (kept) out.push(i);
    });
    return out;
  }, [rows, files, placed, draftOpen]);

  const everyRow = showAll && rows.length <= SHOW_ALL_MAX_ROWS;
  const rangeExtractor = useCallback(
    (range: Range) => {
      if (everyRow) return rows.map((_, i) => i);
      const wanted = new Set(defaultRangeExtractor(range));
      const top = fileAtRow(starts, range.startIndex);
      if (top >= 0) wanted.add(starts[top]);
      for (const i of keptRows) {
        const key = rows[i].key;
        if (wanted.has(i)) seen.current.add(key);
        else if (seen.current.has(key)) wanted.add(i);
      }
      return [...wanted].sort((a, b) => a - b);
    },
    [everyRow, rows, starts, keptRows]
  );

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    getItemKey: (i) => rows[i].key,
    estimateSize: (i) => {
      if (rows[i].kind === "file") return HEADER_HEIGHT;
      if (rows[i].kind === "moved") return THREAD_HEIGHT;
      return ROW_HEIGHT + (threadsAt(i)?.length ?? 0) * THREAD_HEIGHT;
    },
    overscan: 24,
    rangeExtractor,
  });

  // The rows of every open file scroll sideways together, as far as the longest line.
  const columns = useMemo(
    () => (wrap ? 0 : (files ?? []).reduce((most, f) => (isExpanded(f) ? Math.max(most, longestLine(f.lines)) : most), 0)),
    [wrap, files, isExpanded]
  );

  const items = virtualizer.getVirtualItems();
  const firstRow = virtualizer.range?.startIndex ?? 0;
  const topFile = fileAtRow(starts, firstRow);
  const lastFile = fileAtRow(starts, virtualizer.range?.endIndex ?? 0);
  const inView = useMemo(
    () => (files && topFile >= 0 ? files.slice(topFile, lastFile + 1).filter(isExpanded) : []),
    [files, topFile, lastFile, isExpanded]
  );
  const coloursFor = useDiffHighlights(inView);
  const activePath = files?.[topFile]?.path ?? null;

  // A jump waits for the file it opens to have its rows.
  const [jump, setJump] = useState<PRFileFocus | null>(null);
  const jumpTo = useCallback(
    (file: string) => {
      expand(file);
      setJump({ path: file, token: Date.now() });
    },
    [expand]
  );
  const loaded = files !== null;
  useEffect(() => {
    if (focus && loaded) jumpTo(focus.path);
  }, [focus, loaded, jumpTo]);
  useEffect(() => {
    if (!jump || !files) return;
    const at = files.findIndex((f) => f.path === jump.path);
    if (at >= 0) virtualizer.scrollToIndex(starts[at], { align: "start" });
    // The rows are read, not followed: only asking moves the view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jump]);

  // Folding the file being read would leave the view somewhere further down.
  const stayAt = (file: string) => {
    if (file === activePath) setJump({ path: file, token: Date.now() });
  };

  const step = (delta: number) => {
    const next = files?.[topFile + delta];
    if (next) jumpTo(next.path);
  };

  if (!files) {
    return error ? (
      <EmptyState icon={CircleAlert} title="Couldn’t load the diff" description={errorText(error)} />
    ) : (
      <DelayedLoading label="Loading the diff…" />
    );
  }
  if (files.length === 0) return <EmptyState icon={FileDiff} title="No files changed" />;

  const canComment = pr.state === "open" || pr.state === "draft";
  const threadBlock = (t: PullRequestThread) => (
    <div key={t.id} className="max-w-3xl px-3 py-1.5">
      <PRThread path={path} number={pr.number} thread={t} act={act} inline />
    </div>
  );
  const fileList = (onJump: (file: string) => void, className?: string) => (
    <ReviewFileSidebar
      files={files}
      activePath={activePath}
      viewedCount={folds.viewedCount}
      isViewed={isViewed}
      noteCounts={openCounts}
      noteNoun="open conversation"
      onJump={onJump}
      className={className}
    />
  );

  const renderRow = (index: number) => {
    const row = rows[index];
    const file = files[row.file];
    if (row.kind === "file") {
      return (
        <UnderRow>
          <PRDiffFileHeader
            file={file}
            threads={counts.get(file.path)}
            onOpenDiff={
              rangeBase
                ? () =>
                    openDiffViewer(
                      {
                        projectId,
                        repoPath: path,
                        path: file.path,
                        oldPath: file.oldPath,
                        staged: false,
                        commit: pr.headOid,
                        base: rangeBase,
                      },
                      { keep: true }
                    )
                : undefined
            }
            expanded={isExpanded(file)}
            viewed={isViewed(file)}
            onToggleExpanded={(p) => {
              folds.toggleExpanded(p);
              stayAt(p);
            }}
            onToggleViewed={(p) => {
              folds.toggleViewed(p);
              stayAt(p);
            }}
          />
        </UnderRow>
      );
    }
    if (row.kind === "note") return <p className="px-3 py-3 text-xs text-muted-foreground">{row.text}</p>;
    if (row.kind === "moved") {
      return (
        <div className="border-b border-border/40 bg-muted/30 py-1">
          <UnderRow>
            <p className="px-3 pt-1 text-meta text-muted-foreground">On lines that have since changed</p>
            {placed.get(file.path)?.unplaced.map(threadBlock)}
          </UnderRow>
        </div>
      );
    }
    const line = file.lines[row.line];
    const anchor = canComment ? anchorOf(line) : null;
    const threads = threadsAt(index);
    const writing = anchor && draftOpen(file, row.line);
    return (
      <>
        <DiffRow
          line={line}
          html={coloursFor(file)?.get(row.line)}
          wrap={wrap}
          onComment={anchor ? () => setDraft({ file: file.path, ...anchor }) : undefined}
          commentLabel="Comment on this line"
        />
        {threads || writing ? (
          <div className="border-y border-border/40 bg-muted/30">
            <UnderRow>
              {threads?.map(threadBlock)}
              {writing ? (
                <PRLineComment
                  path={path}
                  number={pr.number}
                  file={file.path}
                  anchor={anchor}
                  onClose={() => setDraft(null)}
                  onSubmit={(body) =>
                    act("Comment posted", () =>
                      CommentPullRequestLine(
                        path,
                        pr.number,
                        { commitId: pr.headOid, path: file.path, line: anchor.line, side: anchor.side },
                        body
                      )
                    )
                  }
                />
              ) : null}
            </UnderRow>
          </div>
        ) : null}
      </>
    );
  };

  const topRow = topFile >= 0 ? starts[topFile] : -1;
  return (
    <div
      className="@container flex min-h-0 flex-1 flex-col"
      onKeyDown={(e) => {
        if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest("textarea,input")) return;
        if (e.key === "[") step(-1);
        if (e.key === "]") step(1);
      }}
    >
      <PRFilesToolbar
        path={path}
        pr={pr}
        busy={busy}
        act={act}
        fileCount={files.length}
        viewedCount={folds.viewedCount}
        anyExpanded={folds.anyExpanded}
        sidebarOpen={listOpen}
        onToggleSidebar={fileListShown.toggle}
        onExpandAll={folds.setAllExpanded}
        fileList={(close) =>
          fileList((file) => {
            close();
            jumpTo(file);
          }, "min-h-0 w-full flex-1 border-r-0")
        }
      />
      <div className="flex min-h-0 flex-1">
        {listOpen ? fileList(jumpTo, "hidden @2xl:flex") : null}
        <div ref={scrollRef} tabIndex={-1} className="select-text min-h-0 min-w-0 flex-1 overflow-auto outline-none [container-type:inline-size]">
          <div
            className="relative min-w-full font-mono text-xs"
            style={{ height: virtualizer.getTotalSize(), width: wrap ? undefined : rowWidth(columns, 2) }}
          >
            {items.map((item) => {
              // The file being read keeps its bar at the top.
              const pinned = item.index === topRow;
              return (
                <div
                  key={item.key}
                  data-index={item.index}
                  ref={virtualizer.measureElement}
                  className={cn("left-0 top-0 w-full", pinned ? "sticky z-10" : "absolute")}
                  style={pinned ? undefined : { transform: `translateY(${item.start}px)` }}
                >
                  {renderRow(item.index)}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
