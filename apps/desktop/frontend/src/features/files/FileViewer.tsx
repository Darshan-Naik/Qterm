import { useEffect, useRef, useState } from "react";
import Editor, { type OnMount } from "@monaco-editor/react";
import { KeyCode, KeyMod, type editor as MonacoEditor } from "monaco-editor";
import { Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useUI } from "@/store/ui";
import { FsReadAbsolute, FsReadFile, FsWriteAbsolute, FsWriteFile } from "../../../wailsjs/go/main/App";
import type { FileRead } from "./types";
import { languageOf, mediaKindOf, previewKindOf } from "./fileKinds";
import { didChange, didOpen, ensureLanguage, onDiagnostics } from "./lspClient";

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
  const editorRef = useRef<MonacoEditor.IStandaloneCodeEditor | null>(null);
  const versionRef = useRef(1);
  const languageRef = useRef<string | null>(null);

  const media = mediaKindOf(path);
  const previewKind = previewKindOf(path);
  const monacoTheme = theme === "light" ? "vs" : "vs-dark";

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setDirty(false);
    setSaveError(null);
    setPreview(true);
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
    void (async () => {
      const ensured = await ensureLanguage(projectId, path);
      if (cancelled || !ensured) return;
      languageRef.current = ensured.languageId;
      versionRef.current = 1;
      await didOpen({
        projectId,
        projectPath,
        path,
        languageId: ensured.languageId,
        text: value,
      });
    })();
    const off = onDiagnostics(() => {
      /* diagnostics available via EventsOn; keep listener for readiness */
    });
    return () => {
      cancelled = true;
      off();
    };
  }, [projectId, projectPath, path, result?.kind]);

  useEffect(() => {
    if (revealLine == null || !editorRef.current) return;
    const line = Math.max(1, revealLine);
    editorRef.current.revealLineInCenter(line);
    editorRef.current.setPosition({ lineNumber: line, column: 1 });
    editorRef.current.focus();
  }, [revealLine, revealToken, result?.kind]);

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
        prev
          ? { ...prev, content: value, size: raw.size, mtimeMs: raw.mtimeMs }
          : prev
      );
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const onMount: OnMount = (editor) => {
    editorRef.current = editor;
    editor.addCommand(KeyMod.CtrlCmd | KeyCode.KeyS, () => {
      void save();
    });
  };

  if (media) {
    return (
      <div className="flex h-full items-center justify-center px-4 text-center text-[12px] text-muted-foreground">
        Binary media preview is not available here. Open the file on disk instead.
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

  const showMarkdown = previewKind === "markdown" && preview;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b border-border/60 px-3 py-1.5">
        {previewKind === "markdown" ? (
          <div className="flex items-center gap-1 rounded-md border border-border/60 p-0.5">
            <button
              type="button"
              className={`rounded px-2 py-0.5 text-[11px] ${preview ? "bg-accent" : "text-muted-foreground"}`}
              onClick={() => setPreview(true)}
            >
              Preview
            </button>
            <button
              type="button"
              className={`rounded px-2 py-0.5 text-[11px] ${!preview ? "bg-accent" : "text-muted-foreground"}`}
              onClick={() => setPreview(false)}
            >
              Source
            </button>
          </div>
        ) : null}
        <div className="ml-auto flex items-center gap-2">
          {saveError ? <span className="text-[11px] text-destructive">{saveError}</span> : null}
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
        {showMarkdown ? (
          <pre className="h-full overflow-auto whitespace-pre-wrap break-words p-4 text-[13px] leading-relaxed">
            {value}
          </pre>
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
            }}
          />
        )}
      </div>
    </div>
  );
}
