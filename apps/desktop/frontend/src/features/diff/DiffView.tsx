import "@/lib/monaco/setup";
import { useEffect, useState } from "react";
import { DiffEditor } from "@monaco-editor/react";
import { Loader2 } from "lucide-react";
import { isDarkTheme, useUI } from "@/store/ui";
import { GetGitFileVersions } from "../../../wailsjs/go/main/App";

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
  const [versions, setVersions] = useState<FileVersions | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const monacoTheme = isDarkTheme(theme) ? "vs-dark" : "vs";

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    void GetGitFileVersions(
      projectPath,
      path,
      staged,
      commit || "",
      oldPath || "",
      base || ""
    )
      .then((raw) => {
        if (!alive) return;
        setVersions(asVersions(raw));
      })
      .catch((err) => {
        if (!alive) return;
        setError(err instanceof Error ? err.message : String(err));
        setVersions(null);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [projectPath, path, staged, commit, oldPath, base]);

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center gap-2 text-[12px] text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Loading diff…
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex h-full items-center justify-center px-4 text-center text-[12px] text-destructive">
        {error}
      </div>
    );
  }

  if (!versions) return null;

  return (
    <DiffEditor
      height="100%"
      language={monacoLanguage(versions.language)}
      theme={monacoTheme}
      original={versions.original ?? ""}
      modified={versions.modified ?? ""}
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
