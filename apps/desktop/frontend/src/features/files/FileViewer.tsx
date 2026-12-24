import "@/lib/monaco/setup";
import "./mergeConflicts";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Editor, { type OnMount } from "@monaco-editor/react";
import { KeyCode, KeyMod, Uri, type editor as MonacoEditor } from "monaco-editor";
import {
  Check,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  Globe,
  History,
  Loader2,
  Pencil,
  RotateCcw,
  Save,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { ChatFindBar } from "@/features/chat/ChatFindBar";
import { useChatFind } from "@/features/chat/useChatFind";
import { dismissExclusiveMenus } from "@/hooks/useExclusiveMenu";
import { registerFindHandler } from "@/lib/findController";
import { useMonacoTheme } from "@/lib/monaco/setup";
import { useLineNotes } from "./useLineNotes";
import { browserProjectOf, openBrowserPanel } from "@/features/browser";
import { openInBrowserTab } from "@/features/browser/actions";
import { cn } from "@/lib/utils";
import { formatTime } from "@/lib/formatTime";
import { uiStore, useUI } from "@/store/ui";
import {
  FsMtimeAbsolute,
  FsReadAbsolute,
  FsReadFile,
  FsReveal,
  FsWriteAbsolute,
  FsWriteFile,
  GetGitBlame,
} from "../../../wailsjs/go/main/App";
import { confirm } from "@/lib/confirm";
import { dropUnsaved, setActiveEditor, stashUnsaved, takeUnsaved } from "./unsaved";
import type { FileRead } from "./types";
import { languageOf, mediaKindOf, previewKindOf } from "./fileKinds";
import { keepView, restoreView, takeReveal } from "./editorViewState";
import { attachLsp, type LspNotice } from "./lspClient";
import { attachNavigation } from "./navigation/editorNavigation";
import { MarkdownPreview } from "./MarkdownPreview";
import { SvgPreview } from "./SvgPreview";
import { MediaViewer } from "./viewers/MediaViewer";
import { TablePreview } from "./viewers/TablePreview";
import { toggleLineBlame, useLineBlameEnabled } from "./fileBlamePref";
import { blameHoverMarkdown } from "./blameHover";
import { cachedCommitInfo, cachedCommitPR, ensureWebLinkOpener, loadBlameHover } from "./blameHoverCache";
import { FileHistoryDialog } from "./FileHistoryButton";
import { resolveFileGitTarget } from "./open";

function asFileRead(raw: unknown): FileRead {
  const r = (raw || {}) as Partial<FileRead>;
  return {
    path: r.path || "",
    kind: r.kind || "error",
    size: r.size,
    mtimeMs: r.mtimeMs,
    content: r.content,
    error: r.error || (r.kind === "error" ? "Could not read file" : undefined),
  };
}

function formatSize(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

const BLAME_UNITS: [number, string][] = [
  [365 * 24 * 3600_000, "year"],
  [30 * 24 * 3600_000, "month"],
  [7 * 24 * 3600_000, "week"],
  [24 * 3600_000, "day"],
  [3600_000, "hour"],
  [60_000, "minute"],
];

function formatAgo(ts: number): string {
  const ms = ts < 1e12 ? ts * 1000 : ts;
  const diff = Date.now() - ms;
  for (const [size, name] of BLAME_UNITS) {
    const count = Math.floor(diff / size);
    if (count >= 1) return `${count} ${name}${count === 1 ? "" : "s"} ago`;
  }
  return "just now";
}

const BLAME_HOVER_REST_MS = 600;

type GitBlameData = {
  lines: string[];
  commits: Record<string, { author: string; summary: string; ts: number }>;
};

// The last read of recently opened files: a file opens on it at once and is
// re-read behind it. Small text files only.
const lastRead = new Map<string, FileRead>();
const LAST_READ_MAX = 30;
const LAST_READ_MAX_BYTES = 512 * 1024;

function rememberRead(absPath: string, read: FileRead) {
  lastRead.delete(absPath);
  if (read.kind !== "text" || (read.content?.length ?? 0) > LAST_READ_MAX_BYTES) return;
  lastRead.set(absPath, read);
  if (lastRead.size > LAST_READ_MAX) lastRead.delete(lastRead.keys().next().value as string);
}

/** How often an open, unedited file checks for changes on disk. */
const DISK_CHECK_MS = 4000;
const AUTO_SAVE_KEY = "qterm.editorAutoSave";
const AUTO_SAVE_DEBOUNCE_MS = 1000;

function loadAutoSavePref(): boolean {
  try {
    return window.localStorage.getItem(AUTO_SAVE_KEY) === "true";
  } catch {
    return false;
  }
}

function persistAutoSavePref(enabled: boolean) {
  try {
    window.localStorage.setItem(AUTO_SAVE_KEY, enabled ? "true" : "false");
  } catch {
    // Per-device convenience only.
  }
}

function fileUrlFor(absPath: string): string {
  const encoded = absPath
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/");
  return `file://${encoded.startsWith("/") ? encoded : `/${encoded}`}`;
}

export function FileViewer({
  projectId,
  repoPath,
  path,
  revealLine,
  revealColumn,
  revealToken,
  onDirtyChange,
}: {
  projectId: string | null;
  repoPath?: string;
  path: string;
  revealLine?: number;
  revealColumn?: number;
  revealToken?: number;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const monacoTheme = useMonacoTheme();
  const prefFontSize = useUI((s) => s.fontSize);
  const editorFontSize = Math.min(18, Math.max(11, Math.round(prefFontSize || 13)));
  const editorLineHeight = Math.round(editorFontSize * 1.55);
  const projects = useUI((s) => s.projects);
  const storeProjectPath = useMemo(
    () => (projectId ? projects.find((p) => p.id === projectId)?.path ?? null : null),
    [projectId, projects],
  );
  const projectPath = repoPath || storeProjectPath;
  const gitTarget = useMemo(
    () => resolveFileGitTarget({ projectId, repoPath, path }, projects),
    [projectId, repoPath, path, projects],
  );
  const [result, setResult] = useState<FileRead | null>(null);
  const [value, setValue] = useState("");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [preview, setPreview] = useState(true);
  const [autoSave, setAutoSave] = useState<boolean>(loadAutoSavePref);
  const blameOn = useLineBlameEnabled();
  const [historyOpen, setHistoryOpen] = useState(false);
  const [previewFindOpen, setPreviewFindOpen] = useState(false);
  const [previewFindFocus, setPreviewFindFocus] = useState(0);
  const previewContainerRef = useRef<HTMLDivElement>(null);
  const [blameRefresh, setBlameRefresh] = useState(0);
  const [blameData, setBlameData] = useState<GitBlameData | null>(null);
  const [diagCount, setDiagCount] = useState(0);
  const [lspNotice, setLspNotice] = useState<LspNotice | null>(null);
  // Bumped on each editor mount, so the language server & blame re-attach.
  const [editorGen, setEditorGen] = useState(0);
  const editorRef = useRef<MonacoEditor.IStandaloneCodeEditor | null>(null);
  const valueRef = useRef("");
  const saveRef = useRef<(opts?: { silentConflict?: boolean }) => Promise<void>>(async () => {});
  const gitTargetRef = useRef(gitTarget);
  gitTargetRef.current = gitTarget;

  // Absolute paths are read directly; project-relative ones go through the
  // project so its root guard applies. Stat and stash always use the absolute.
  const useAbs = !projectId || (!!repoPath && repoPath !== storeProjectPath);
  const targetPath =
    useAbs && repoPath && !path.startsWith("/")
      ? `${repoPath.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`
      : path;
  const absPath =
    useAbs || path.startsWith("/")
      ? targetPath
      : `${(projectPath || "").replace(/\/+$/, "")}/${path}`;
  const dirtyRef = useRef(false);
  const savingRef = useRef(false);
  const diskMtimeRef = useRef<number | undefined>(undefined);
  dirtyRef.current = dirty;
  savingRef.current = saving;
  diskMtimeRef.current = result?.mtimeMs;

  const fileUri = Uri.file(absPath).toString();
  const [modelPath, setModelPath] = useState<string | undefined>(undefined);
  const media = mediaKindOf(path);
  const previewKind = previewKindOf(path);
  const isHtml = /\.html?$/i.test(path);
  valueRef.current = value;

  useEffect(() => {
    onDirtyChange?.(dirty);
    setActiveEditor({ path: absPath, dirty });
  }, [dirty, onDirtyChange, absPath]);

  // Leaving the file keeps its unsaved edits for when it is opened again.
  useEffect(() => {
    return () => {
      setActiveEditor(null);
      if (dirtyRef.current) stashUnsaved(absPath, editorRef.current?.getValue() ?? valueRef.current);
      else dropUnsaved(absPath);
    };
  }, [absPath]);

  // Agents edit files while they are open: reload a clean buffer when the
  // file changes on disk. A dirty buffer is left alone; Save asks first.
  useEffect(() => {
    if (result?.kind !== "text") return;
    let alive = true;
    const check = async () => {
      if (document.hidden || dirtyRef.current || savingRef.current) return;
      const known = diskMtimeRef.current;
      const onDisk = await FsMtimeAbsolute(absPath).catch(() => 0);
      if (!alive || !onDisk || !known || Math.round(onDisk) === Math.round(known)) return;
      const raw = useAbs ? await FsReadAbsolute(targetPath) : await FsReadFile(projectId!, path);
      if (!alive || dirtyRef.current) return;
      const next = asFileRead(raw);
      if (next.kind !== "text") return;
      rememberRead(absPath, next);
      setResult(next);
      setValue(next.content || "");
    };
    const timer = window.setInterval(() => void check(), DISK_CHECK_MS);
    const onFocus = () => void check();
    window.addEventListener("focus", onFocus);
    return () => {
      alive = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [result?.kind, absPath, useAbs, targetPath, projectId, path]);

  useEffect(() => {
    let alive = true;
    setDirty(false);
    setSaveError(null);
    setDiagCount(0);
    const cached = takeUnsaved(absPath) === undefined ? lastRead.get(absPath) : undefined;
    if (cached) {
      setResult(cached);
      setValue(cached.content || "");
      setModelPath(fileUri);
      setLoading(false);
    } else {
      setLoading(true);
    }
    const load = async () => {
      try {
        const raw = useAbs ? await FsReadAbsolute(targetPath) : await FsReadFile(projectId!, path);
        if (!alive) return;
        const next = asFileRead(raw);
        rememberRead(absPath, next);
        const disk = next.kind === "text" ? next.content || "" : "";
        if (cached) {
          if (dirtyRef.current) return;
          setResult(next);
          if (next.kind === "text" && disk !== cached.content) setValue(disk);
          return;
        }
        setResult(next);
        const stashed = next.kind === "text" ? takeUnsaved(absPath) : undefined;
        setValue(stashed ?? disk);
        setModelPath(fileUri);
        if (stashed !== undefined && stashed !== disk) setDirty(true);
      } catch (err) {
        if (!alive) return;
        setResult({
          path,
          kind: "error",
          error: err instanceof Error ? err.message : String(err),
        });
      } finally {
        if (alive) setLoading(false);
      }
    };
    void load();
    return () => {
      alive = false;
    };
  }, [projectId, repoPath, storeProjectPath, path]);

  const editorShown = result?.kind === "text" && !(previewKind && preview);
  const previewShown = result?.kind === "text" && Boolean(previewKind && preview);
  const previewFind = useChatFind(previewContainerRef, previewFindOpen && previewShown);

  useEffect(() => {
    if (!previewShown && previewFindOpen) setPreviewFindOpen(false);
  }, [previewShown, previewFindOpen]);

  // Register Cmd+F for this file view (Monaco find widget or preview find bar).
  useEffect(() => {
    return registerFindHandler("editor", () => {
      if (editorShown && editorRef.current) {
        editorRef.current.focus();
        void editorRef.current.getAction("actions.find")?.run();
        return true;
      }
      if (previewShown) {
        setPreviewFindOpen(true);
        setPreviewFindFocus((n) => n + 1);
        return true;
      }
      return false;
    });
  }, [editorShown, previewShown]);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor || !editorShown || !projectId || useAbs || modelPath !== fileUri) return;
    const sub = attachLsp({
      editor,
      projectId,
      relPath: path,
      onNotice: setLspNotice,
      onDiagnostics: setDiagCount,
    });
    return () => {
      sub.dispose();
      setLspNotice(null);
    };
  }, [editorGen, editorShown, projectId, useAbs, path, modelPath, fileUri]);

  // A file outside the project (or in one of its other checkouts) has no
  // language server here, but its imports can still be followed.
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor || !editorShown || modelPath !== fileUri) return;
    const sub = attachNavigation(editor, {
      projectId: useAbs ? null : projectId,
      path: useAbs ? absPath : path,
      absPath,
      root: projectPath || "",
    });
    return () => sub.dispose();
  }, [editorGen, editorShown, projectId, useAbs, path, absPath, projectPath, modelPath, fileUri]);

  // Back to where the file was left. The model is on its file by now, and
  // the editor still exists when this is cleaned up on unmount.
  useLayoutEffect(() => {
    const editor = editorRef.current;
    if (!editor || !editorShown || modelPath !== fileUri) return;
    restoreView(absPath, editor);
    return () => {
      if (editorRef.current === editor) keepView(absPath, editor);
    };
  }, [editorGen, editorShown, absPath, modelPath, fileUri]);

  // The place the file was opened at, once the editor (editorGen) is there: it
  // mounts a moment after the file is read.
  useEffect(() => {
    const editor = editorRef.current;
    if (revealLine == null || !editor || !editorShown) return;
    if (!takeReveal(absPath, `${revealLine}:${revealColumn ?? 1}:${revealToken ?? ""}`)) return;
    const at = { lineNumber: Math.max(1, revealLine), column: Math.max(1, revealColumn ?? 1) };
    // Created hidden, it doesn't know its height yet, which centring needs.
    editor.layout();
    editor.setPosition(at);
    editor.revealPositionInCenter(at);
    editor.focus();
  }, [absPath, revealLine, revealColumn, revealToken, editorGen, editorShown]);

  // Fetch git blame for the file when enabled and when the file is saved/updated.
  useEffect(() => {
    if (!blameOn || !gitTarget || result?.kind !== "text") {
      setBlameData(null);
      return;
    }
    let alive = true;
    void GetGitBlame(gitTarget.repoPath, gitTarget.relPath)
      .then((blame) => {
        if (!alive) return;
        const parsed = blame as GitBlameData | null;
        if (parsed && Array.isArray(parsed.lines) && parsed.lines.length > 0) {
          setBlameData(parsed);
        } else {
          setBlameData(null);
        }
      })
      .catch(() => {
        if (!alive) return;
        setBlameData(null);
      });
    return () => {
      alive = false;
    };
  }, [blameOn, gitTarget?.repoPath, gitTarget?.relPath, blameRefresh, result?.kind, result?.mtimeMs]);

  // Inline end-of-line blame note on the cursor's current line. Its hover
  // shows the whole commit and its pull request, read once the cursor rests.
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor || !blameOn || !blameData || dirty || !editorShown) return;
    ensureWebLinkOpener();
    const decorations = editor.createDecorationsCollection();
    let alive = true;
    let rest: ReturnType<typeof setTimeout> | undefined;
    const show = () => {
      const model = editor.getModel();
      const line = editor.getPosition()?.lineNumber;
      if (!model || !line) {
        decorations.clear();
        return;
      }
      const hash = blameData.lines[line - 1];
      if (hash === undefined) {
        decorations.clear();
        return;
      }
      const commit = hash && blameData.commits ? blameData.commits[hash] : null;
      const note = commit
        ? `${commit.author}, ${formatAgo(commit.ts)} · ${commit.summary}`
        : "Not committed yet";
      const repo = gitTargetRef.current?.repoPath;
      let hoverMessage: { value: string } | undefined;
      if (commit && hash && repo) {
        const info = cachedCommitInfo(repo, hash);
        hoverMessage = {
          value: blameHoverMarkdown(
            {
              hash,
              author: info?.author || commit.author,
              email: info?.email,
              when: formatTime(info?.ts || commit.ts),
              subject: info?.subject || commit.summary,
              body: info?.body,
              url: info?.url,
            },
            cachedCommitPR(repo, hash),
          ),
        };
        clearTimeout(rest);
        if (info === undefined || cachedCommitPR(repo, hash) === undefined) {
          rest = setTimeout(() => {
            void loadBlameHover(repo, hash).then(() => {
              if (alive && blameData.lines[(editor.getPosition()?.lineNumber ?? 0) - 1] === hash) show();
            });
          }, BLAME_HOVER_REST_MS);
        }
      }
      const column = model.getLineMaxColumn(line);
      decorations.set([
        {
          range: {
            startLineNumber: line,
            startColumn: column,
            endLineNumber: line,
            endColumn: column,
          },
          options: {
            after: { content: `    ${note}`, inlineClassName: "line-blame-note" },
            hoverMessage,
            showIfCollapsed: true,
          },
        },
      ]);
    };
    show();
    const sub = editor.onDidChangeCursorPosition(show);
    return () => {
      alive = false;
      clearTimeout(rest);
      sub.dispose();
      try {
        decorations.clear();
      } catch {
        /* editor already disposed */
      }
    };
  }, [editorGen, blameOn, blameData, dirty, editorShown]);

  useLineNotes({
    editor: editorShown ? editorRef.current : null,
    editorGen,
    projectId: useAbs ? null : projectId,
    path,
    version: result?.mtimeMs ?? 0,
    dirty,
  });

  const revert = () => {
    if (result?.kind !== "text") return;
    const disk = result.content ?? "";
    setValue(disk);
    setDirty(false);
    setSaveError(null);
    dropUnsaved(absPath);
  };

  const save = async (opts?: { silentConflict?: boolean }) => {
    const content = editorRef.current?.getValue() ?? valueRef.current;
    const known = diskMtimeRef.current;
    if (known) {
      const onDisk = await FsMtimeAbsolute(absPath).catch(() => 0);
      if (onDisk && Math.round(onDisk) !== Math.round(known)) {
        if (opts?.silentConflict) {
          setSaveError("Changed on disk — click Save to overwrite");
          return;
        }
        const overwrite = await confirm({
          title: "File changed on disk",
          description: "Saving replaces the newer version.",
          confirmLabel: "Overwrite",
          destructive: true,
        });
        if (!overwrite) return;
      }
    }
    setSaving(true);
    setSaveError(null);
    try {
      const raw = useAbs
        ? await FsWriteAbsolute(targetPath, content)
        : await FsWriteFile(projectId!, path, content);
      if (!raw?.ok) {
        setSaveError(raw?.error || "Save failed");
        return;
      }
      setDirty(false);
      dropUnsaved(absPath);
      setBlameRefresh((n) => n + 1);
      setResult((prev) => {
        const next = prev ? { ...prev, content, size: raw.size, mtimeMs: raw.mtimeMs } : prev;
        if (next) rememberRead(absPath, next);
        return next;
      });
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };
  saveRef.current = save;

  // Debounced auto-save for clean edits without disk conflicts.
  useEffect(() => {
    if (!autoSave || !dirty || result?.kind !== "text") return;
    const timer = window.setTimeout(() => {
      if (!dirtyRef.current || savingRef.current) return;
      void saveRef.current({ silentConflict: true });
    }, AUTO_SAVE_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [autoSave, dirty, value, result?.kind, absPath]);

  const toggleAutoSave = () => {
    setAutoSave((cur) => {
      const next = !cur;
      persistAutoSavePref(next);
      return next;
    });
  };

  const onMount: OnMount = (editor) => {
    editorRef.current = editor;
    editor.addCommand(KeyMod.CtrlCmd | KeyCode.KeyS, () => {
      void saveRef.current();
    });
    editor.addAction({
      id: "qterm.toggleBlame",
      label: "Toggle Git Blame",
      contextMenuGroupId: "navigation",
      contextMenuOrder: 90,
      run: () => {
        toggleLineBlame();
      },
    });
    editor.addAction({
      id: "qterm.fileHistory",
      label: "File History",
      contextMenuGroupId: "navigation",
      contextMenuOrder: 91,
      run: () => {
        if (gitTargetRef.current) setHistoryOpen(true);
      },
    });
    editor.onDidDispose(() => {
      if (editorRef.current === editor) editorRef.current = null;
    });
    setEditorGen((n) => n + 1);
  };

  if (media) {
    return (
      <MediaViewer
        kind={media}
        projectId={projectId}
        path={useAbs ? targetPath : path}
        absPath={absPath}
        absolute={useAbs}
      />
    );
  }

  if (loading && !result) {
    return (
      <div className="flex h-full items-center justify-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Loading…
      </div>
    );
  }

  if (!result) return null;

  if (result.kind === "error") {
    return (
      <div className="flex h-full items-center justify-center px-4 text-center text-xs text-destructive">
        {result.error || "Could not read file"}
      </div>
    );
  }

  if (result.kind === "binary") {
    return (
      <div className="flex h-full items-center justify-center px-4 text-center text-xs text-muted-foreground">
        Binary file{typeof result.size === "number" ? ` (${formatSize(result.size)})` : ""}.
      </div>
    );
  }

  if (result.kind === "too-large") {
    return (
      <div className="flex h-full items-center justify-center px-4 text-center text-xs text-muted-foreground">
        File is {typeof result.size === "number" ? formatSize(result.size) : "too large"} — too large to preview.
      </div>
    );
  }

  const displayPath = result.path || path;

  const handleReveal = () => {
    void FsReveal(projectId && !repoPath ? projectId : "", projectId && !repoPath ? path : absPath)
      .then((res) => {
        if (res && !res.ok) toast.error(res.error || "Could not reveal file");
      })
      .catch(() => toast.error("Could not reveal file"));
  };

  const handleCopyPath = () => {
    void navigator.clipboard?.writeText(absPath).then(
      () => toast.success("Path copied", { description: absPath }),
      () => toast.error("Could not copy path"),
    );
  };

  const handleCopyRelativePath = () => {
    const rel = gitTarget?.relPath || path;
    void navigator.clipboard?.writeText(rel).then(
      () => toast.success("Relative path copied", { description: rel }),
      () => toast.error("Could not copy path"),
    );
  };

  const handleOpenInBrowser = () => {
    if (!absPath) return;
    const targetProjectId = projectId || browserProjectOf(uiStore.get());
    openBrowserPanel(targetProjectId);
    void openInBrowserTab(targetProjectId, fileUrlFor(absPath));
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-panel">
      <ContextMenu
        onOpenChange={(open) => {
          if (open) dismissExclusiveMenus();
        }}
      >
        <ContextMenuTrigger asChild>
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/60 bg-sidebar/40 px-3 py-1.5 text-[11px] text-muted-foreground">
            <span className="flex min-w-0 items-center gap-2">
              <span className="truncate font-mono">{displayPath}</span>
              {dirty ? (
                <span
                  className="inline-block size-1.5 shrink-0 rounded-full bg-amber-400"
                  title="Unsaved changes"
                />
              ) : null}
              {lspNotice ? (
                <span
                  className="inline-flex shrink-0 items-center gap-1 text-[10px] text-muted-foreground/80"
                  title={lspNotice.detail}
                >
                  {lspNotice.busy ? <Loader2 className="size-2.5 animate-spin" /> : null}
                  {lspNotice.text}
                </span>
              ) : diagCount > 0 ? (
                <span className="shrink-0 text-[10px] text-muted-foreground/80">
                  {diagCount} issue{diagCount === 1 ? "" : "s"}
                </span>
              ) : null}
            </span>

            <span className="flex shrink-0 items-center gap-2">
              {saveError ? <span className="text-destructive">{saveError}</span> : null}
              {isHtml && absPath ? (
                <button
                  type="button"
                  onClick={handleOpenInBrowser}
                  className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground"
                  title="Open in built-in browser"
                >
                  <Globe className="size-3" />
                  Open in browser
                </button>
              ) : null}
              {previewKind ? (
                <button
                  type="button"
                  onClick={() => setPreview((v) => !v)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground"
                  title={preview ? "Show source" : "Show preview"}
                >
                  {preview ? (
                    <>
                      <Pencil className="size-3" />
                      Edit
                    </>
                  ) : (
                    <>
                      <Eye className="size-3" />
                      Preview
                    </>
                  )}
                </button>
              ) : null}
              <button
                type="button"
                aria-pressed={autoSave}
                onClick={toggleAutoSave}
                className={cn(
                  "inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 transition-colors",
                  autoSave
                    ? "bg-primary/15 text-primary hover:bg-primary/25"
                    : "text-muted-foreground hover:bg-muted/40 hover:text-foreground",
                )}
                title={autoSave ? "Auto-save enabled" : "Enable auto-save"}
              >
                <Clock className="size-3" />
                Auto-save
              </button>
              {saving ? (
                <span
                  className="inline-flex items-center gap-1 rounded px-1 text-muted-foreground"
                  aria-label="Saving"
                >
                  <Loader2 className="size-3 animate-spin" />
                  Saving…
                </span>
              ) : dirty ? (
                <span className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={revert}
                    disabled={saving}
                    className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground disabled:opacity-50"
                  >
                    <RotateCcw className="size-3" />
                    Revert
                  </button>
                  <button
                    type="button"
                    onClick={() => void save()}
                    disabled={saving}
                    className="inline-flex cursor-pointer items-center gap-1 rounded bg-primary/15 px-1.5 py-0.5 text-primary transition-colors hover:bg-primary/25 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Save className="size-3" />
                    Save
                  </button>
                </span>
              ) : (
                <span
                  className="inline-flex items-center gap-1 rounded px-1 text-muted-foreground"
                  title="Saved"
                  aria-label="Saved"
                >
                  <Check className="size-3.5 text-emerald-500" />
                  <span>Saved</span>
                </span>
              )}
            </span>
          </div>
        </ContextMenuTrigger>
        <ContextMenuContent
          className="w-48"
          onCloseAutoFocus={(e) => e.preventDefault()}
        >
          {gitTarget ? (
            <>
              <ContextMenuItem onSelect={() => toggleLineBlame()}>
                <UserRound className="size-3.5 opacity-70" />
                {blameOn ? "Hide Blame" : "Show Blame"}
              </ContextMenuItem>
              <ContextMenuItem onSelect={() => setHistoryOpen(true)}>
                <History className="size-3.5 opacity-70" />
                File History
              </ContextMenuItem>
              <ContextMenuSeparator />
            </>
          ) : null}
          <ContextMenuItem onSelect={handleReveal}>
            <ExternalLink className="size-3.5 opacity-70" />
            Reveal in Finder
          </ContextMenuItem>
          <ContextMenuItem onSelect={handleCopyPath}>
            <Copy className="size-3.5 opacity-70" />
            Copy Path
          </ContextMenuItem>
          <ContextMenuItem onSelect={handleCopyRelativePath}>
            <Copy className="size-3.5 opacity-70" />
            Copy Relative Path
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
      <div className="relative min-h-0 flex-1">
        {previewKind === "markdown" && preview ? (
          <div ref={previewContainerRef} className="h-full min-h-0">
            <MarkdownPreview
              source={value}
              projectId={useAbs ? null : projectId}
              repoPath={useAbs && !path.startsWith("/") ? repoPath : undefined}
              path={path}
            />
          </div>
        ) : previewKind === "table" && preview ? (
          <div ref={previewContainerRef} className="h-full min-h-0">
            <TablePreview source={value} path={path} />
          </div>
        ) : previewKind === "svg" && preview ? (
          <div ref={previewContainerRef} className="h-full min-h-0">
            <SvgPreview source={value} name={path.split("/").pop() || path} />
          </div>
        ) : (
          <Editor
            height="100%"
            path={modelPath}
            language={languageOf(path)}
            theme={monacoTheme}
            value={value}
            onChange={(next) => {
              const text = next ?? "";
              setValue(text);
              setDirty(true);
            }}
            onMount={onMount}
            options={{
              fontFamily: "SF Mono, JetBrains Mono, Menlo, monospace",
              fontSize: editorFontSize,
              lineHeight: editorLineHeight,
              minimap: { enabled: false },
              scrollBeyondLastLine: false,
              renderWhitespace: "selection",
              tabSize: 2,
              automaticLayout: true,
              wordWrap: "off",
              smoothScrolling: true,
              cursorBlinking: "smooth",
              padding: { top: 8, bottom: 8 },
              multiCursorModifier: "alt",
            }}
          />
        )}
        {previewFindOpen && previewShown ? (
          <ChatFindBar
            query={previewFind.query}
            current={previewFind.current}
            count={previewFind.count}
            focusToken={previewFindFocus}
            placeholder="Find in file"
            onQuery={previewFind.search}
            onStep={previewFind.step}
            onClose={() => setPreviewFindOpen(false)}
          />
        ) : null}
      </div>
      {historyOpen && gitTarget ? (
        <FileHistoryDialog
          open={true}
          onOpenChange={(next) => {
            if (!next) setHistoryOpen(false);
          }}
          projectId={gitTarget.projectId}
          repoPath={gitTarget.repoPath}
          path={gitTarget.relPath}
        />
      ) : null}
    </div>
  );
}
