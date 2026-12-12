import "@/lib/monaco/setup";
import { useEffect, useRef, useState } from "react";
import { DiffEditor } from "@monaco-editor/react";
import { Loader2 } from "lucide-react";
import { isDarkTheme, useUI } from "@/store/ui";
import type { editor } from "monaco-editor";
import { useGitFileVersions } from "@/queries";

type FileVersions = {
  original: string | null;
  modified: string | null;
  language: string;
};

function asVersions(raw: unknown): FileVersions {
  const v = (raw || {}) as Partial<FileVersions>;
  return {
    original: v.original ?? null,
    modified: v.modified ?? null,
    language: v.language || "plaintext",
  };
}

function monacoLanguage(lang: string): string {
  switch (lang) {
    case "typescriptreact":
      return "typescript";
    case "javascriptreact":
      return "javascript";
    default:
      return lang || "plaintext";
  }
}

/** A working-tree diff is re-read on this beat while open. */
const POLL_MS = 4_000;

type ScrollPos = { top: number; left: number };

export function DiffView({
  projectPath,
  path,
  staged,
  commit,
  oldPath,
  base,
  sideBySide = true,
}: {
  projectPath: string;
  path: string;
  staged: boolean;
  commit?: string;
  oldPath?: string;
  base?: string;
  sideBySide?: boolean;
}) {
  const theme = useUI((s) => s.theme);
  const monacoTheme = isDarkTheme(theme) ? "vs-dark" : "vs";
  const q = useGitFileVersions({ path: projectPath, file: path, staged, commit, oldPath, base }, true);
  const { refetch } = q;
  const live = !commit;
  const [shown, setShown] = useState<FileVersions | null>(() => (q.data ? asVersions(q.data) : null));
  const editorRef = useRef<editor.IStandaloneDiffEditor | null>(null);
  const pendingScroll = useRef<ScrollPos | null>(null);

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
        cur.language === next.language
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

  return (
    <DiffEditor
      height="100%"
      language={monacoLanguage(shown.language)}
      theme={monacoTheme}
      original={shown.original ?? ""}
      modified={shown.modified ?? ""}
      onMount={(ed) => {
        editorRef.current = ed;
      }}
      options={{
        readOnly: true,
        renderSideBySide: sideBySide,
        automaticLayout: true,
        fontSize: 13,
        minimap: { enabled: false },
        scrollBeyondLastLine: false,
      }}
    />
  );
}
