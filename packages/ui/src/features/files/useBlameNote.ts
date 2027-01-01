import { useEffect, useState } from "react";
import type { editor as MonacoEditor } from "monaco-editor";
import { formatTime } from "@/lib/formatTime";
import { GetGitBlame } from "../../../wailsjs/go/main/App";
import { blameHoverMarkdown } from "./blameHover";
import { cachedCommitInfo, cachedCommitPR, ensureWebLinkOpener, loadBlameHover } from "./blameHoverCache";
import type { FileGitTarget } from "./fileGitTarget";

type GitBlame = {
  lines: string[];
  commits: Record<string, { author: string; summary: string; ts: number }>;
};

const UNITS: [number, string][] = [
  [365 * 24 * 3600_000, "year"],
  [30 * 24 * 3600_000, "month"],
  [7 * 24 * 3600_000, "week"],
  [24 * 3600_000, "day"],
  [3600_000, "hour"],
  [60_000, "minute"],
];

/** The whole commit and its pull request are read once the cursor rests. */
const HOVER_REST_MS = 600;

function formatAgo(ts: number): string {
  const diff = Date.now() - (ts < 1e12 ? ts * 1000 : ts);
  for (const [size, name] of UNITS) {
    const count = Math.floor(diff / size);
    if (count >= 1) return `${count} ${name}${count === 1 ? "" : "s"} ago`;
  }
  return "just now";
}

/**
 * Who last changed the line the cursor is on, at its end, with the whole commit
 * on hover. Held back while there are unsaved edits, which move the lines.
 */
export function useBlameNote({
  editor,
  target,
  version,
  dirty,
}: {
  editor: MonacoEditor.IStandaloneCodeEditor | null;
  /** Null while blame is off, or the file isn't in git. */
  target: FileGitTarget | null;
  /** Changes when the file on disk does. */
  version: string;
  dirty: boolean;
}) {
  const [blame, setBlame] = useState<GitBlame | null>(null);
  const repoPath = target?.repoPath;
  const relPath = target?.relPath;

  useEffect(() => {
    if (!repoPath || !relPath) {
      setBlame(null);
      return;
    }
    let alive = true;
    void GetGitBlame(repoPath, relPath)
      .catch(() => null)
      .then((raw) => {
        const next = raw as GitBlame | null;
        if (alive) setBlame(next?.lines?.length ? next : null);
      });
    return () => {
      alive = false;
    };
  }, [repoPath, relPath, version]);

  useEffect(() => {
    if (!editor || !repoPath || !blame || dirty) return;
    ensureWebLinkOpener();
    const decorations = editor.createDecorationsCollection();
    let alive = true;
    let rest: ReturnType<typeof setTimeout> | undefined;
    const show = () => {
      const model = editor.getModel();
      const line = editor.getPosition()?.lineNumber;
      const hash = line ? blame.lines[line - 1] : undefined;
      if (!model || !line || hash === undefined || line > model.getLineCount()) {
        decorations.clear();
        return;
      }
      const commit = hash ? blame.commits?.[hash] : undefined;
      let hover: { value: string } | undefined;
      if (commit) {
        const info = cachedCommitInfo(repoPath, hash);
        const pull = cachedCommitPR(repoPath, hash);
        hover = {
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
            pull,
          ),
        };
        clearTimeout(rest);
        if (info === undefined || pull === undefined) {
          rest = setTimeout(() => {
            void loadBlameHover(repoPath, hash).then(() => {
              if (alive && blame.lines[(editor.getPosition()?.lineNumber ?? 0) - 1] === hash) show();
            });
          }, HOVER_REST_MS);
        }
      }
      const note = commit ? `${commit.author}, ${formatAgo(commit.ts)} · ${commit.summary}` : "Not committed yet";
      const column = model.getLineMaxColumn(line);
      decorations.set([
        {
          range: { startLineNumber: line, startColumn: column, endLineNumber: line, endColumn: column },
          options: {
            after: { content: `    ${note}`, inlineClassName: "line-blame-note" },
            hoverMessage: hover,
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
  }, [editor, repoPath, blame, dirty]);
}
