import "@/lib/monaco/setup";
import { useEffect, useRef, useState } from "react";
import Editor, { type OnMount } from "@monaco-editor/react";
import { KeyCode, KeyMod, type editor as MonacoEditor, type IDisposable } from "monaco-editor";
import { Eye, EyeOff, GitCommitHorizontal, Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BrowserOpenURL } from "../../../wailsjs/runtime/runtime";
import { useUI, isDarkTheme } from "@/store/ui";
import {
  FsMtimeAbsolute,
  FsReadAbsolute,
  FsReadFile,
  FsWriteAbsolute,
  FsWriteFile,
  GetGitBlame,
  OpenInFinder,
} from "../../../wailsjs/go/main/App";
import { confirm } from "@/lib/confirm";
import { dropUnsaved, setActiveEditor, stashUnsaved, takeUnsaved } from "./unsaved";
import type { FileRead } from "./types";
import { languageOf, mediaKindOf, previewKindOf } from "./fileKinds";
import { didChange, didOpen, ensureLanguage, gotoDefinition, onDiagnostics, type LspDiagnostic } from "./lspClient";
import { MarkdownPreview } from "./MarkdownPreview";
import { openFileViewer } from "./open";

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

/** How often an open, unedited file checks for changes on disk. */
const DISK_CHECK_MS = 4000;

export function FileViewer({
  projectId,
  repoPath,
  path,
  revealLine,
  revealToken,
  onDirtyChange,
}: {
  projectId: string | null;
  repoPath?: string;
  path: string;
  revealLine?: number;
  revealToken?: number;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const theme = useUI((s) => s.theme);
  const storeProjectPath = useUI((s) =>
    projectId ? s.projects.find((p) => p.id === projectId)?.path ?? null : null
  );
  const projectPath = repoPath || storeProjectPath;
  const [result, setResult] = useState<FileRead | null>(null);
  const [value, setValue] = useState("");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [preview, setPreview] = useState(true);
  const [blameOn, setBlameOn] = useState(false);
  const [blameRefresh, setBlameRefresh] = useState(0);
  const [blameTip, setBlameTip] = useState<string | null>(null);
  const [diagCount, setDiagCount] = useState(0);
  const editorRef = useRef<MonacoEditor.IStandaloneCodeEditor | null>(null);
  const versionRef = useRef(1);
  const languageRef = useRef<string | null>(null);
  const valueRef = useRef("");
  const saveRef = useRef<() => Promise<void>>(async () => {});
  const gotoRef = useRef<() => Promise<void>>(async () => {});
  const didChangeTimer = useRef<number | null>(null);
  const blameDecorations = useRef<string[]>([]);
  const diagDecorations = useRef<string[]>([]);
  const disposables = useRef<IDisposable[]>([]);

  // Absolute paths are read directly; project-relative ones go through the
  // project so its root guard applies. Stat and stash always use the absolute.
  const useAbs = !projectId || (!!repoPath && repoPath !== storeProjectPath);
  const targetPath =
    useAbs && repoPath && !path.startsWith("/")
      ? `${repoPath.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`
      : path;
  const absPath = useAbs || path.startsWith("/") ? targetPath : `${(projectPath || "").replace(/\/+$/, "")}/${path}`;
  const dirtyRef = useRef(false);
  const savingRef = useRef(false);
  const diskMtimeRef = useRef<number | undefined>(undefined);
  dirtyRef.current = dirty;
  savingRef.current = saving;
  diskMtimeRef.current = result?.mtimeMs;

  const media = mediaKindOf(path);
  const md = previewKindOf(path) === "markdown";
  const monacoTheme = isDarkTheme(theme) ? "vs-dark" : "vs";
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
    setLoading(true);
    setDirty(false);
    setSaveError(null);
    setBlameTip(null);
    setDiagCount(0);
    const load = async () => {
      try {
        const raw = useAbs ? await FsReadAbsolute(targetPath) : await FsReadFile(projectId!, path);
        if (!alive) return;
        const next = asFileRead(raw);
        setResult(next);
        const disk = next.kind === "text" ? next.content || "" : "";
        const stashed = next.kind === "text" ? takeUnsaved(absPath) : undefined;
        setValue(stashed ?? disk);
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

  useEffect(() => {
    if (!projectId || !projectPath || result?.kind !== "text") return;
    let cancelled = false;
    let off: (() => void) | undefined;
    void (async () => {
      const ensured = await ensureLanguage(projectId, path);
      if (cancelled || !ensured || ensured.status.state === "unavailable") return;
      languageRef.current = ensured.languageId;
      versionRef.current = 1;
      await didOpen({
        projectId,
        projectPath,
        path,
        languageId: ensured.languageId,
        text: valueRef.current,
      });
      off = onDiagnostics(projectId, path, projectPath, (diags) => {
        setDiagCount(diags.length);
        applyDiagnostics(diags);
      });
    })();
    return () => {
      cancelled = true;
      off?.();
    };
  }, [projectId, projectPath, path, result?.kind]);

  useEffect(() => {
    if (revealLine == null || !editorRef.current) return;
    const line = Math.max(1, revealLine);
    editorRef.current.revealLineInCenter(line);
    editorRef.current.setPosition({ lineNumber: line, column: 1 });
    editorRef.current.focus();
  }, [revealLine, revealToken, result?.kind]);

  useEffect(() => {
    if (!blameOn || !projectPath || !editorRef.current) {
      if (editorRef.current) {
        blameDecorations.current = editorRef.current.deltaDecorations(blameDecorations.current, []);
      }
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const blame = await GetGitBlame(projectPath, path);
        if (cancelled || !editorRef.current || !blame?.lines) return;
        const decorations = blame.lines.map((hash, idx) => {
          const commit = hash && blame.commits ? blame.commits[hash] : null;
          const tip = commit
            ? `${commit.author} · ${(commit.summary || "").slice(0, 80)}`
            : "Not committed";
          return {
            range: {
              startLineNumber: idx + 1,
              startColumn: 1,
              endLineNumber: idx + 1,
              endColumn: 1,
            },
            options: {
              isWholeLine: true,
              linesDecorationsClassName: hash ? "qterm-blame-bar" : "qterm-blame-bar-empty",
              overviewRuler: undefined,
              hoverMessage: { value: tip },
            },
          };
        });
        blameDecorations.current = editorRef.current.deltaDecorations(
          blameDecorations.current,
          decorations
        );
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [blameOn, projectPath, path, blameRefresh, result?.kind]);

  const applyDiagnostics = (diags: LspDiagnostic[]) => {
    const editor = editorRef.current;
    if (!editor) return;
    const decorations = diags
      .map((d) => {
        const start = d.range?.start;
        const end = d.range?.end;
        if (!start) return null;
        const severity = d.severity ?? 2;
        const cls =
          severity <= 1 ? "qterm-diag-error" : severity === 2 ? "qterm-diag-warn" : "qterm-diag-info";
        return {
          range: {
            startLineNumber: (start.line || 0) + 1,
            startColumn: (start.character || 0) + 1,
            endLineNumber: (end?.line || start.line || 0) + 1,
            endColumn: (end?.character || start.character || 0) + 1,
          },
          options: {
            inlineClassName: cls,
            hoverMessage: { value: d.message || "Diagnostic" },
            minimap: { color: severity <= 1 ? "#ef4444" : "#f59e0b", position: 1 as const },
          },
        };
      })
      .filter(Boolean) as MonacoEditor.IModelDeltaDecoration[];
    diagDecorations.current = editor.deltaDecorations(diagDecorations.current, decorations);
  };

  const save = async () => {
    const content = editorRef.current?.getValue() ?? valueRef.current;
    // Don't silently overwrite a change made on disk (often the agent's)
    // since this file was loaded.
    const known = diskMtimeRef.current;
    if (known) {
      const onDisk = await FsMtimeAbsolute(absPath).catch(() => 0);
      if (onDisk && Math.round(onDisk) !== Math.round(known)) {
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
      setResult((prev) =>
        prev ? { ...prev, content, size: raw.size, mtimeMs: raw.mtimeMs } : prev
      );
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };
  saveRef.current = save;
  gotoRef.current = async () => {
    const editor = editorRef.current;
    if (!editor || !projectId || !projectPath || !languageRef.current) return;
    const pos = editor.getPosition();
    if (!pos) return;
    const target = await gotoDefinition({
      projectId,
      projectPath,
      path,
      languageId: languageRef.current,
      line: pos.lineNumber,
      character: pos.column - 1,
    });
    if (!target) return;
    openFileViewer({
      projectId,
      repoPath,
      path: target.path,
      revealLine: target.line,
      revealToken: Date.now(),
    });
  };

  useEffect(() => {
    return () => {
      if (didChangeTimer.current) window.clearTimeout(didChangeTimer.current);
    };
  }, []);

  const onMount: OnMount = (editor, monaco) => {
    editorRef.current = editor;
    for (const d of disposables.current) d.dispose();
    disposables.current = [];
    editor.addCommand(KeyMod.CtrlCmd | KeyCode.KeyS, () => {
      void saveRef.current();
    });
    editor.addCommand(KeyMod.CtrlCmd | KeyCode.F12, () => {
      void gotoRef.current();
    });
    // Inject calm blame gutter styles once.
    monaco.editor.defineTheme("qterm-blame-dark", {
      base: "vs-dark",
      inherit: true,
      rules: [],
      colors: {},
    });
  };

  if (media) {
    const abs = projectPath ? `${projectPath.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}` : path;
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-4 text-center text-[12px] text-muted-foreground">
        <p>{media === "image" ? "Image preview opens via Finder or your default viewer." : "Open this file on disk to preview media."}</p>
        <div className="flex items-center gap-2">
          <Button type="button" size="sm" variant="secondary" onClick={() => void OpenInFinder(abs)}>
            Reveal in Finder
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => BrowserOpenURL(`file://${abs}`)}>
            Open externally
          </Button>
        </div>
      </div>
    );
  }

  if (loading && !result) {
    return (
      <div className="flex h-full items-center justify-center gap-2 text-[12px] text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Loading…
      </div>
    );
  }

  if (!result) return null;

  if (result.kind === "error") {
    return (
      <div className="flex h-full items-center justify-center px-4 text-center text-[12px] text-destructive">
        {result.error || "Could not read file"}
      </div>
    );
  }

  if (result.kind === "binary") {
    return (
      <div className="flex h-full items-center justify-center px-4 text-center text-[12px] text-muted-foreground">
        Binary file
      </div>
    );
  }

  if (result.kind === "too-large") {
    return (
      <div className="flex h-full items-center justify-center px-4 text-center text-[12px] text-muted-foreground">
        File is too large to open here
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-1 border-b border-border/60 px-2 py-1">
        {saveError ? (
          <span className="text-[11px] text-destructive">{saveError}</span>
        ) : dirty ? (
          <span className="text-[11px] text-muted-foreground">Unsaved</span>
        ) : diagCount > 0 ? (
          <span className="text-[11px] text-muted-foreground">{diagCount} issue{diagCount === 1 ? "" : "s"}</span>
        ) : (
          <span className="text-[11px] text-muted-foreground">{path.split("/").pop()}</span>
        )}
        {blameTip ? <span className="truncate text-[11px] text-muted-foreground">{blameTip}</span> : null}
        <div className="ml-auto flex items-center gap-0.5">
          {md ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 gap-1.5 px-2 text-[11px]"
              onClick={() => setPreview((v) => !v)}
            >
              {preview ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
              {preview ? "Edit" : "Preview"}
            </Button>
          ) : null}
          {projectPath ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 gap-1.5 px-2 text-[11px]"
              onClick={() => setBlameOn((v) => !v)}
            >
              <GitCommitHorizontal className="size-3.5" />
              {blameOn ? "Hide blame" : "Blame"}
            </Button>
          ) : null}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 gap-1.5 px-2 text-[11px]"
            disabled={!dirty || saving}
            onClick={() => void save()}
          >
            {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
            Save
          </Button>
        </div>
      </div>
      <div className="min-h-0 flex-1">
        {md && preview ? (
          <MarkdownPreview source={value} />
        ) : (
          <Editor
            height="100%"
            language={languageOf(path)}
            theme={monacoTheme}
            value={value}
            onChange={(next) => {
              const text = next ?? "";
              setValue(text);
              setDirty(true);
              if (projectId && projectPath && languageRef.current) {
                const langId = languageRef.current;
                if (didChangeTimer.current) window.clearTimeout(didChangeTimer.current);
                didChangeTimer.current = window.setTimeout(() => {
                  didChangeTimer.current = null;
                  versionRef.current += 1;
                  void didChange({
                    projectId,
                    projectPath,
                    path,
                    languageId: langId,
                    text: valueRef.current,
                    version: versionRef.current,
                  });
                }, 150);
              }
            }}
            onMount={onMount}
            options={{
              automaticLayout: true,
              fontSize: 13,
              minimap: { enabled: false },
              scrollBeyondLastLine: false,
              wordWrap: "on",
              renderWhitespace: "selection",
              padding: { top: 8, bottom: 8 },
              glyphMargin: blameOn,
            }}
          />
        )}
      </div>
      <style>{`
        .qterm-blame-bar { border-left: 2px solid color-mix(in oklab, var(--muted-foreground) 45%, transparent); margin-left: 3px; }
        .qterm-blame-bar-empty { border-left: 2px solid transparent; margin-left: 3px; }
        .qterm-diag-error { text-decoration: wavy underline #ef4444; }
        .qterm-diag-warn { text-decoration: wavy underline #f59e0b; }
        .qterm-diag-info { text-decoration: wavy underline #60a5fa; }
      `}</style>
    </div>
  );
}
