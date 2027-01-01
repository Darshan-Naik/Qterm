import "@/lib/monaco/setup";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CircleAlert, FileDiff } from "lucide-react";
import { Uri, type editor } from "monaco-editor";
import { DelayedLoading } from "@/components/ui/delayed-loading";
import { EmptyState } from "@/components/ui/empty-state";
import { languageOf } from "@/features/files/fileKinds";
import { useLiveFolder } from "@/hooks/useLiveFolder";
import { registerFindHandler } from "@/lib/findController";
import { useMonacoTheme } from "@/lib/monaco/setup";
import { useNarrow } from "@/lib/narrow";
import { useGitFileVersions } from "@/queries";
import { useUI } from "@/store/ui";
import { keepDiffView, restoreDiffView } from "./diffViewState";
import { DeletedFileView } from "./DeletedFileView";
import { TextDiff } from "./TextDiff";
import { useDiffNotes, type DiffNote, type DiffNotedRange } from "./useDiffNotes";

type FileVersions = {
  original: string | null;
  modified: string | null;
  binary: boolean;
};

function asVersions(raw: unknown): FileVersions {
  const v = (raw || {}) as Partial<FileVersions>;
  return {
    original: v.original ?? null,
    modified: v.modified ?? null,
    binary: !!v.binary,
  };
}

/** Every pixel of a phone's width is the text's. */
const NARROW_OPTIONS: editor.IStandaloneDiffEditorConstructionOptions = {
  renderSideBySide: false,
  renderOverviewRuler: false,
  diffWordWrap: "on",
  lineNumbersMinChars: 3,
  folding: false,
  scrollbar: { verticalScrollbarSize: 6 },
};

/** A working-tree diff is re-read on this beat while open. */
const POLL_MS = 4_000;
let diffInstanceSeq = 0;

type ScrollPos = { top: number; left: number };

/** A diff in Monaco. Without a `commit` it follows the files while `shown`. */
export function DiffView({
  viewKey,
  projectPath,
  path,
  staged,
  commit,
  oldPath,
  base,
  sideBySide = true,
  shown: inSight = true,
  onAddNote,
  notedRanges,
  onDeleted,
  isFront,
}: {
  /** What its place is kept under while it isn't on the page. */
  viewKey: string;
  projectPath: string;
  path: string;
  staged: boolean;
  commit?: string;
  oldPath?: string;
  base?: string;
  sideBySide?: boolean;
  /** False while another tab is in front of it. */
  shown?: boolean;
  onAddNote?: (note: DiffNote) => void;
  notedRanges?: readonly DiffNotedRange[];
  /** Hears whether the change deleted the file: there is nothing to open then. */
  onDeleted?: (deleted: boolean) => void;
  /** Whether ⌘F is for this diff: others may be open beside it. */
  isFront?: () => boolean;
}) {
  const monacoTheme = useMonacoTheme();
  const narrow = useNarrow();
  const prefFontSize = useUI((s) => s.fontSize);
  const editorFontSize = Math.min(18, Math.max(11, Math.round(prefFontSize || 13)));

  const q = useGitFileVersions({ path: projectPath, file: path, staged, commit, oldPath, base }, true);
  const { refetch } = q;
  const [shown, setShown] = useState<FileVersions | null>(() => (q.data ? asVersions(q.data) : null));
  const editorRef = useRef<editor.IStandaloneDiffEditor | null>(null);
  const deletedRef = useRef<editor.IStandaloneCodeEditor | null>(null);
  const pendingScroll = useRef<ScrollPos | null>(null);
  const notes = useDiffNotes({ noted: notedRanges, onAdd: onAddNote });

  const isFrontRef = useRef(isFront);
  isFrontRef.current = isFront;

  // Unique virtual model URIs carrying the file's real extension so Monaco's
  // TS/JS worker parses .ts/.tsx/.js/.jsx syntax cleanly without colliding
  // with FileViewer models.
  const instanceIdRef = useRef<number>(0);
  if (instanceIdRef.current === 0) instanceIdRef.current = ++diffInstanceSeq;

  const { originalModelPath, modifiedModelPath } = useMemo(() => {
    const id = instanceIdRef.current;
    const origRel = (oldPath || path).replace(/^\/+/, "");
    const modRel = path.replace(/^\/+/, "");
    return {
      originalModelPath: Uri.from({
        scheme: "inmemory",
        authority: `diff-original-${id}`,
        path: `/${origRel}`,
      }).toString(),
      modifiedModelPath: Uri.from({
        scheme: "inmemory",
        authority: `diff-modified-${id}`,
        path: `/${modRel}`,
      }).toString(),
    };
  }, [oldPath, path]);

  useLayoutEffect(() => () => keepDiffView(viewKey, editorRef.current), [viewKey]);

  const deleted = !!shown && !shown.binary && shown.modified === null && shown.original !== null;
  useEffect(() => onDeleted?.(deleted), [deleted, onDeleted]);

  useEffect(() => {
    return registerFindHandler("editor", () => {
      const diff = editorRef.current;
      const old = diff?.getOriginalEditor();
      const target = old?.hasTextFocus() ? old : (diff?.getModifiedEditor() ?? deletedRef.current);
      if (!target) return false;
      target.focus();
      void target.getAction("actions.find")?.run();
      return true;
    }, () => isFrontRef.current?.() ?? true);
  }, []);

  // A commit can't change; anything else follows the working tree.
  const live = !commit && inSight;
  useLiveFolder(projectPath, () => void refetch(), { enabled: live, pollMs: POLL_MS });
  const wasLive = useRef(live);
  useEffect(() => {
    if (live && !wasLive.current) void refetch();
    wasLive.current = live;
  }, [live, refetch]);

  // Swap in new text only when it changed, remembering where the reader was:
  // Monaco resets the scroll when a read-only model's value is replaced.
  useEffect(() => {
    if (!q.data) return;
    const next = asVersions(q.data);
    setShown((cur) => {
      if (
        cur &&
        cur.original === next.original &&
        cur.modified === next.modified &&
        cur.binary === next.binary
      ) {
        return cur;
      }
      const mod = editorRef.current?.getModifiedEditor();
      if (cur && mod) pendingScroll.current = { top: mod.getScrollTop(), left: mod.getScrollLeft() };
      return next;
    });
  }, [q.data]);

  useEffect(() => {
    const pos = pendingScroll.current;
    const mod = editorRef.current?.getModifiedEditor();
    if (!pos || !mod) return;
    pendingScroll.current = null;
    mod.setScrollPosition({ scrollTop: pos.top, scrollLeft: pos.left });
    // The diff is recomputed after the value lands and may re-layout once.
    const raf = requestAnimationFrame(() => mod.setScrollPosition({ scrollTop: pos.top, scrollLeft: pos.left }));
    return () => cancelAnimationFrame(raf);
  }, [shown]);

  if (!shown) {
    if (q.error) return <EmptyState icon={CircleAlert} title="Couldn’t load the diff" description={String(q.error)} />;
    return <DelayedLoading label="Loading the diff…" />;
  }
  if (shown.binary) return <EmptyState icon={FileDiff} title="Binary file" />;

  const options: editor.IStandaloneEditorConstructionOptions = {
    readOnly: true,
    automaticLayout: true,
    glyphMargin: !!onAddNote,
    fontFamily: "SF Mono, JetBrains Mono, Menlo, monospace",
    fontSize: editorFontSize,
    lineHeight: Math.round(editorFontSize * 1.55),
    minimap: { enabled: false },
    scrollBeyondLastLine: false,
    renderWhitespace: "selection",
  };

  if (deleted) {
    return (
      <>
        <DeletedFileView
          text={shown.original ?? ""}
          language={languageOf(path)}
          theme={monacoTheme}
          modelPath={originalModelPath}
          options={options}
          onMount={(pane) => {
            deletedRef.current = pane;
            pane.onDidDispose(() => {
              if (deletedRef.current === pane) deletedRef.current = null;
            });
            notes.attach(pane, "original");
          }}
        />
        {notes.box}
      </>
    );
  }

  if ((shown.original ?? "") === (shown.modified ?? "")) {
    return <EmptyState icon={FileDiff} title="No changes in the text" />;
  }

  return (
    <>
      <TextDiff
        editorRef={editorRef}
        language={languageOf(path)}
        theme={monacoTheme}
        original={shown.original ?? ""}
        modified={shown.modified ?? ""}
        originalModelPath={originalModelPath}
        modifiedModelPath={modifiedModelPath}
        options={{
          ...options,
          renderSideBySide: sideBySide,
          ...(narrow ? NARROW_OPTIONS : null),
          // A change of indent is a change.
          ignoreTrimWhitespace: false,
        }}
        onMount={(diff) => {
          notes.attach(diff.getOriginalEditor(), "original");
          notes.attach(diff.getModifiedEditor(), "modified");
          restoreDiffView(viewKey, diff);
        }}
      />
      {notes.box}
    </>
  );
}
