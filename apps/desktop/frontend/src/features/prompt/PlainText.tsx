import { useMemo, type ReactNode } from "react";
import { useMentionedFile } from "@/features/chat/useMentionedFile";
import { findPathCandidates } from "@/features/terminal/filePathLinks";

type FileMentionProps = {
  children: string;
  cwd: string;
  path: string;
  line?: number;
  onOpenFile: (path: string) => void;
};

/** A path in a sentence: a link once it is known to name a file, so "and/or" or a version never is. */
function FileMention({ children, cwd, path, line, onOpenFile }: FileMentionProps) {
  const abs = useMentionedFile(cwd, path);
  if (!abs) return children;
  return (
    <button
      type="button"
      title="Open the file"
      onClick={() => onOpenFile(line ? `${abs}:${line}` : abs)}
      className="rounded-sm font-medium text-primary underline-offset-2 hover:underline focus-ring"
    >
      {children}
    </button>
  );
}

/** The words between a prompt's tags, with the files they name opening on a click. */
export function PlainText({ text, cwd, onOpenFile }: { text: string; cwd: string; onOpenFile: (path: string) => void }) {
  return useMemo(() => {
    const parts: ReactNode[] = [];
    let from = 0;
    for (const { start, end, path, line } of findPathCandidates(text)) {
      if (start > from) parts.push(text.slice(from, start));
      parts.push(
        <FileMention key={start} cwd={cwd} path={path} line={line} onOpenFile={onOpenFile}>
          {text.slice(start, end)}
        </FileMention>
      );
      from = end;
    }
    if (from < text.length) parts.push(text.slice(from));
    return <>{parts}</>;
  }, [text, cwd, onOpenFile]);
}
