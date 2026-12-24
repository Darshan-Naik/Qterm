import "@/lib/monaco/setup";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { DiffEditor } from "@monaco-editor/react";
import { Loader2, X } from "lucide-react";
import { Uri, type editor } from "monaco-editor";
import { languageOf } from "@/features/files/fileKinds";
import { registerFindHandler } from "@/lib/findController";
import { useMonacoTheme } from "@/lib/monaco/setup";
import { useGitFileVersions } from "@/queries";
import type { ReviewNoteSide } from "@/features/review/reviewNotes";
import { useUI } from "@/store/ui";

type FileVersions = {
  original: string | null;
  modified: string | null;
  binary: boolean;
};

export type DiffNoteDraftInput = {
  line: number;
  endLine?: number;
  side: ReviewNoteSide;
  text: string;
  codeSnippet?: string;
};

export type DiffNotedRange = {
  line: number;
  endLine?: number;
  side: ReviewNoteSide;
};

function asVersions(raw: unknown): FileVersions {
  const v = (raw || {}) as Partial<FileVersions>;
  return {
    original: v.original ?? null,
    modified: v.modified ?? null,
    binary: !!v.binary,
  };
}

/** A working-tree diff is re-read on this beat while open. */
const POLL_MS = 4_000;
const NOTE_SNIPPET_MAX_LINES = 30;
// Monaco enum numeric values: MouseTargetType.GUTTER_GLYPH_MARGIN = 2,
// ContentWidgetPositionPreference.ABOVE = 1, BELOW = 2.
const GUTTER_GLYPH_MARGIN = 2;
const WIDGET_ABOVE = 1;
const WIDGET_BELOW = 2;
const NOTE_WIDGET_ID = "qterm.diff-review-note-draft";
const NOTE_STYLE_ID = "qterm-diff-note-styles";

let diffInstanceSeq = 0;

function ensureDiffNoteStyles() {
  if (typeof document === "undefined") return;
  if (document.getElementById(NOTE_STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = NOTE_STYLE_ID;
  style.textContent = `
.qterm-diff-note-glyph {
  cursor: pointer;
  position: relative;
}
.qterm-diff-note-glyph::before {
  content: "+";
  display: flex;
  align-items: center;
  justify-content: center;
  width: 15px;
  height: 15px;
  margin: 2px auto 0;
  border-radius: 4px;
  background: var(--primary);
  color: var(--primary-foreground);
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
  font-family: var(--font-sans);
}
.qterm-diff-noted-line {
  background: color-mix(in oklab, var(--primary) 10%, transparent);
}
.qterm-diff-noted-mark {
  border-left: 2px solid var(--primary);
}
`;
  document.head.appendChild(style);
}

type ScrollPos = { top: number; left: number };

type NoteAnchor = {
  side: ReviewNoteSide;
  line: number;
  endLine?: number;
  codeSnippet?: string;
};

type NoteDraft = {
  anchor: NoteAnchor;
  pane: editor.ICodeEditor;
  node: HTMLDivElement;
};

function InlineNotePopover({
  anchor,
  onSave,
  onCancel,
}: {
  anchor: NoteAnchor;
  onSave: (text: string) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState("");
  const label =
    anchor.endLine && anchor.endLine > anchor.line
      ? `Lines ${anchor.line}–${anchor.endLine}`
      : `Line ${anchor.line}`;

  const submit = () => {
    const trimmed = text.trim();
    if (!trimmed) return;
    onSave(trimmed);
  };

  return (
    <div
      className="z-50 w-80 max-w-[78vw] rounded-lg border border-border bg-popover p-2.5 text-popover-foreground shadow-lg"
      onKeyDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <span className="font-medium text-foreground">
          {label}
          {anchor.side === "original" ? " (before changes)" : ""}
        </span>
        <button
          type="button"
          aria-label="Cancel note"
          onClick={onCancel}
          className="flex size-4 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <X className="size-3" />
        </button>
      </div>
      <textarea
        autoFocus
        rows={2}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            onCancel();
          } else if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            submit();
          }
        }}
        placeholder="Add a review note… (Enter to save)"
        className="w-full resize-none rounded-md border border-border/70 bg-background px-2 py-1.5 text-[12px] leading-snug text-foreground outline-none placeholder:text-muted-foreground/70 focus-visible:ring-1 focus-visible:ring-ring"
      />
      <div className="mt-1.5 flex items-center justify-end gap-1.5">
        <button
          type="button"
          onClick={onCancel}
          className="cursor-pointer rounded px-2 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={!text.trim()}
          onClick={submit}
          className="cursor-pointer rounded bg-primary px-2.5 py-0.5 text-[11px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Add note
        </button>
      </div>
    </div>
  );
}

export function DiffView({
  projectPath,
  path,
  staged,
  commit,
  oldPath,
  base,
  sideBySide = true,
  onAddNote,
  notedRanges,
}: {
  projectPath: string;
  path: string;
  staged: boolean;
  commit?: string;
  oldPath?: string;
  base?: string;
  sideBySide?: boolean;
  onAddNote?: (note: DiffNoteDraftInput) => void;
  notedRanges?: readonly DiffNotedRange[];
}) {
  const monacoTheme = useMonacoTheme();
  const prefFontSize = useUI((s) => s.fontSize);
  const editorFontSize = Math.min(18, Math.max(11, Math.round(prefFontSize || 13)));
  const editorLineHeight = Math.round(editorFontSize * 1.55);

  const q = useGitFileVersions({ path: projectPath, file: path, staged, commit, oldPath, base }, true);
  const { refetch } = q;
  const live = !commit;
  const [shown, setShown] = useState<FileVersions | null>(() => (q.data ? asVersions(q.data) : null));
  const editorRef = useRef<editor.IStandaloneDiffEditor | null>(null);
  const pendingScroll = useRef<ScrollPos | null>(null);
  const [mounted, setMounted] = useState(false);
  const [draft, setDraft] = useState<NoteDraft | null>(null);

  const onAddNoteRef = useRef(onAddNote);
  onAddNoteRef.current = onAddNote;

  const notedMarksRef = useRef<{
    original: editor.IEditorDecorationsCollection;
    modified: editor.IEditorDecorationsCollection;
  } | null>(null);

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

  useEffect(() => {
    if (onAddNote) ensureDiffNoteStyles();
  }, [onAddNote]);

  // Clear open note composer when switching diff targets.
  useEffect(() => {
    setDraft(null);
  }, [projectPath, path, staged, commit, oldPath, base]);

  // Anchor the inline note composer to the clicked line via Monaco's content widget.
  useEffect(() => {
    if (!draft) return;
    const targetLine = draft.anchor.endLine ?? draft.anchor.line;
    const widget: editor.IContentWidget = {
      getId: () => NOTE_WIDGET_ID,
      getDomNode: () => draft.node,
      getPosition: () => ({
        position: { lineNumber: targetLine, column: 1 },
        preference: [WIDGET_BELOW, WIDGET_ABOVE],
      }),
    };
    try {
      draft.pane.addContentWidget(widget);
    } catch {
      return;
    }
    return () => {
      try {
        draft.pane.removeContentWidget(widget);
      } catch {
        // Editor already disposed.
      }
    };
  }, [draft]);

  // Highlight lines that carry unsent review notes.
  useEffect(() => {
    const marks = notedMarksRef.current;
    if (!mounted || !marks) return;
    const toDecorations = (side: ReviewNoteSide) =>
      (notedRanges ?? [])
        .filter((r) => r.side === side)
        .map((r) => ({
          range: {
            startLineNumber: r.line,
            startColumn: 1,
            endLineNumber: r.endLine ?? r.line,
            endColumn: 1,
          },
          options: {
            isWholeLine: true,
            className: "qterm-diff-noted-line",
            linesDecorationsClassName: "qterm-diff-noted-mark",
          },
        }));
    try {
      marks.original.set(toDecorations("original"));
      marks.modified.set(toDecorations("modified"));
    } catch {
      // Editor already disposed.
    }
  }, [mounted, notedRanges, shown]);

  const comparable =
    !!shown && !shown.binary && (shown.original ?? "") !== (shown.modified ?? "");

  // The editor's texts are let go of here, whenever it leaves the page. They
  // come off the widget first (Monaco throws when one it still shows is
  // disposed), which has to happen before the wrapper's own clean-up: a
  // layout effect is undone ahead of that one.
  useLayoutEffect(() => {
    if (!comparable) return;
    return () => {
      const ed = editorRef.current;
      editorRef.current = null;
      notedMarksRef.current = null;
      setMounted(false);
      if (!ed) return;
      try {
        const model = ed.getModel();
        ed.setModel(null);
        model?.original?.dispose();
        model?.modified?.dispose();
      } catch {
        // Already torn down.
      }
    };
  }, [comparable]);

  useEffect(() => {
    return registerFindHandler("editor", () => {
      const diff = editorRef.current;
      if (!diff) return false;
      const orig = diff.getOriginalEditor();
      const mod = diff.getModifiedEditor();
      const target = orig.hasTextFocus() ? orig : mod;
      target.focus();
      void target.getAction("actions.find")?.run();
      return true;
    });
  }, []);

  // A commit can't change; anything else follows the working tree.
  useEffect(() => {
    if (!live) return;
    const tick = () => {
      if (!document.hidden) void refetch();
    };
    const timer = window.setInterval(tick, POLL_MS);
    window.addEventListener("focus", tick);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", tick);
    };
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

  const wireNoteGutter = (pane: editor.ICodeEditor, side: ReviewNoteSide) => {
    const hover = pane.createDecorationsCollection();
    const showAt = (lineNumber: number | null) => {
      hover.set(
        lineNumber === null || !onAddNoteRef.current
          ? []
          : [
              {
                range: {
                  startLineNumber: lineNumber,
                  startColumn: 1,
                  endLineNumber: lineNumber,
                  endColumn: 1,
                },
                options: { glyphMarginClassName: "qterm-diff-note-glyph" },
              },
            ],
      );
    };
    pane.onMouseMove((event) => showAt(event.target.position?.lineNumber ?? null));
    pane.onMouseLeave(() => showAt(null));
    pane.onMouseDown((event) => {
      const model = pane.getModel();
      const line = event.target.position?.lineNumber;
      if (!onAddNoteRef.current || !model || !line || event.target.type !== GUTTER_GLYPH_MARGIN) {
        return;
      }
      let startLine = line;
      let endLine = line;
      const selection = pane.getSelection();
      if (selection && !selection.isEmpty()) {
        const last =
          selection.endColumn === 1 && selection.endLineNumber > selection.startLineNumber
            ? selection.endLineNumber - 1
            : selection.endLineNumber;
        if (line >= selection.startLineNumber && line <= last) {
          startLine = selection.startLineNumber;
          endLine = last;
        }
      }
      const snippetEnd = Math.min(endLine, startLine + NOTE_SNIPPET_MAX_LINES - 1);
      const codeSnippet = model.getValueInRange({
        startLineNumber: startLine,
        startColumn: 1,
        endLineNumber: snippetEnd,
        endColumn: model.getLineMaxColumn(snippetEnd),
      });
      setDraft({
        anchor: {
          side,
          line: startLine,
          endLine: endLine > startLine ? endLine : undefined,
          codeSnippet,
        },
        pane,
        node: document.createElement("div"),
      });
    });
  };

  if (!shown) {
    if (q.error) {
      return (
        <div className="flex h-full items-center justify-center px-4 text-center text-[12px] text-destructive">
          {String(q.error)}
        </div>
      );
    }
    return (
      <div className="flex h-full items-center justify-center gap-2 text-[12px] text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Loading diff…
      </div>
    );
  }

  if (!comparable) {
    return (
      <div className="flex h-full items-center justify-center px-4 text-center text-[12px] text-muted-foreground">
        {shown.binary ? "Binary file" : "No changes in the text"}
      </div>
    );
  }

  return (
    <>
      <DiffEditor
        height="100%"
        language={languageOf(path)}
        theme={monacoTheme}
        original={shown.original ?? ""}
        modified={shown.modified ?? ""}
        originalModelPath={originalModelPath}
        modifiedModelPath={modifiedModelPath}
        keepCurrentOriginalModel
        keepCurrentModifiedModel
        onMount={(ed) => {
          editorRef.current = ed;
          const orig = ed.getOriginalEditor();
          const mod = ed.getModifiedEditor();
          notedMarksRef.current = {
            original: orig.createDecorationsCollection(),
            modified: mod.createDecorationsCollection(),
          };
          wireNoteGutter(orig, "original");
          wireNoteGutter(mod, "modified");
          setMounted(true);
        }}
        options={{
          readOnly: true,
          renderSideBySide: sideBySide,
          automaticLayout: true,
          glyphMargin: Boolean(onAddNote),
          fontFamily: "SF Mono, JetBrains Mono, Menlo, monospace",
          fontSize: editorFontSize,
          lineHeight: editorLineHeight,
          minimap: { enabled: false },
          scrollBeyondLastLine: false,
          renderWhitespace: "selection",
          // A change of indent is a change.
          ignoreTrimWhitespace: false,
        }}
      />
      {draft && onAddNote
        ? createPortal(
            <InlineNotePopover
              anchor={draft.anchor}
              onSave={(text) => {
                onAddNote({ ...draft.anchor, text });
                setDraft(null);
              }}
              onCancel={() => setDraft(null)}
            />,
            draft.node,
          )
        : null}
    </>
  );
}
