import { useEffect, useRef, useState } from "react";
import Editor, { type OnMount } from "@monaco-editor/react";
import { KeyCode, KeyMod, type editor as MonacoEditor, type IDisposable } from "monaco-editor";
import { Eye, EyeOff, GitCommitHorizontal, Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useUI } from "@/store/ui";
import { FsReadAbsolute, FsReadFile, FsWriteAbsolute, FsWriteFile, GetGitBlame } from "../../../wailsjs/go/main/App";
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

export function FileViewer({
  projectId,
  path,
  revealLine,
  revealToken,
}: {
  projectId: string | null;
  path: string;
  revealLine?: number;
  revealToken?: number;
}) {
  const theme = useUI((s) => s.theme);
  const projectPath = useUI((s) =>
    projectId ? s.projects.find((p) => p.id === projectId)?.path ?? null : null
  );
  const [result, setResult] = useState<FileRead | null>(null);
  const [value, setValue] = useState("");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [preview, setPreview] = useState(true);
  const [blameOn, setBlameOn] = useState(false);
  const [blameTip, setBlameTip] = useState<string | null>(null);
  const [diagCount, setDiagCount] = useState(0);
  const editorRef = useRef<MonacoEditor.IStandaloneCodeEditor | null>(null);
  const versionRef = useRef(1);
  const languageRef = useRef<string | null>(null);
  const valueRef = useRef("");
  const blameDecorations = useRef<string[]>([]);
  const diagDecorations = useRef<string[]>([]);
  const disposables = useRef<IDisposable[]>([]);

  const media = mediaKindOf(path);
  const md = previewKindOf(path) === "markdown";
  const monacoTheme = theme === "light" ? "vs" : "vs-dark";
  valueRef.current = value;

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setDirty(false);
    setSaveError(null);
    setBlameTip(null);
    setDiagCount(0);
    const load = async () => {
      try {
        const raw = projectId
          ? await FsReadFile(projectId, path)
          : await FsReadAbsolute(path);
        if (!alive) return;
        const next = asFileRead(raw);
        setResult(next);
        setValue(next.kind === "text" ? next.content || "" : "");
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
  }, [projectId, path]);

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
  }, [blameOn, projectPath, path, value]);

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
    setSaving(true);
    setSaveError(null);
    try {
      const raw = projectId
        ? await FsWriteFile(projectId, path, value)
        : await FsWriteAbsolute(path, value);
      if (!raw?.ok) {
        setSaveError(raw?.error || "Save failed");
        return;
      }
      setDirty(false);
      setResult((prev) =>
        prev ? { ...prev, content: value, size: raw.size, mtimeMs: raw.mtimeMs } : prev
      );
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const onMount: OnMount = (editor, monaco) => {
    editorRef.current = editor;
    for (const d of disposables.current) d.dispose();
    disposables.current = [];
    editor.addCommand(KeyMod.CtrlCmd | KeyCode.KeyS, () => {
      void save();
    });
    editor.addCommand(KeyMod.CtrlCmd | KeyCode.F12, () => {
      void (async () => {
        if (!projectId || !projectPath || !languageRef.current) return;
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
          path: target.path,
          revealLine: target.line,
          revealToken: Date.now(),
        });
      })();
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
    if (media === "image") {
      return (
        <div className="flex h-full items-center justify-center overflow-auto p-4">
          <img src={`file://${abs}`} alt="" className="max-h-full max-w-full object-contain" />
        </div>
      );
    }
    return (
      <div className="flex h-full items-center justify-center px-4 text-center text-[12px] text-muted-foreground">
        Open this file on disk to preview media.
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
                versionRef.current += 1;
                void didChange({
                  projectId,
                  projectPath,
                  path,
                  languageId: languageRef.current,
                  text,
                  version: versionRef.current,
                });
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
