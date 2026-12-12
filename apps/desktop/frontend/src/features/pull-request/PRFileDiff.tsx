import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2, MessageSquarePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { parseDiff } from "@/features/diff/parseDiff";
import {
  CommentPullRequestLine,
  GetPullRequestDiff,
  GetPullRequestHeadCommit,
  ListPullRequestThreads,
} from "../../../wailsjs/go/main/App";

type Thread = {
  id: string;
  path: string;
  line: number;
  side: string;
  resolved: boolean;
  comments: Array<{ author: string; body: string }>;
};

export function PRFileDiff({
  path,
  number,
  filePath,
}: {
  path: string;
  number: number;
  filePath: string;
}) {
  const [diff, setDiff] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [threads, setThreads] = useState<Thread[]>([]);
  const [commentLine, setCommentLine] = useState<number | null>(null);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [head, setHead] = useState("");
  const seqRef = useRef(0);

  const reload = useCallback(async () => {
    const seq = ++seqRef.current;
    setLoading(true);
    setError("");
    try {
      const [diffRes, threadRes, sha] = await Promise.all([
        GetPullRequestDiff(path, number, filePath),
        ListPullRequestThreads(path, number),
        GetPullRequestHeadCommit(path, number),
      ]);
      if (seqRef.current !== seq) return;
      if (!diffRes?.ok) {
        setError(diffRes?.error || "Could not load diff");
        setDiff("");
      } else {
        setDiff(diffRes.diff || "");
      }
      setHead(sha || "");
      const list = Array.isArray(threadRes?.threads) ? threadRes.threads : [];
      setThreads(
        list
          .filter((t) => t?.path === filePath)
          .map((t) => ({
            id: String(t.id || ""),
            path: String(t.path || ""),
            line: Number(t.line) || 0,
            side: String(t.side || "right"),
            resolved: !!t.resolved,
            comments: Array.isArray(t.comments)
              ? t.comments.map((c) => ({
                  author: String(c?.author || ""),
                  body: String(c?.body || ""),
                }))
              : [],
          }))
      );
    } catch (err) {
      if (seqRef.current !== seq) return;
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      if (seqRef.current === seq) setLoading(false);
    }
  }, [path, number, filePath]);

  useEffect(() => {
    setCommentLine(null);
    setBody("");
    void reload();
    return () => {
      seqRef.current += 1;
    };
  }, [reload]);

  const parsedLines = useMemo(() => {
    if (!diff.trim()) return [];
    const normalized = diff.startsWith("diff --git ")
      ? diff
      : `diff --git a/${filePath} b/${filePath}\n${diff}`;
    const files = parseDiff(normalized);
    if (files.length > 0 && files[0].lines.length > 0) {
      return files[0].lines;
    }
    return diff.split("\n").map((text) => ({
      kind: "context" as const,
      oldNo: null,
      newNo: null,
      text,
    }));
  }, [diff, filePath]);

  const submit = async () => {
    if (!commentLine || !body.trim() || !head) return;
    setBusy(true);
    setError("");
    try {
      const res = await CommentPullRequestLine(
        path,
        number,
        { commitId: head, path: filePath, line: commentLine, side: "right" },
        body.trim()
      );
      if (!res?.ok) {
        setError(res?.error || "Comment failed");
        return;
      }
      setBody("");
      setCommentLine(null);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-8 text-xs text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Loading diff…
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-col gap-2">
      {error ? <p className="text-[11px] text-destructive">{error}</p> : null}
      {threads.length > 0 ? (
        <div className="space-y-2 rounded-md border border-border/60 p-2">
          <div className="text-[10px] uppercase tracking-[0.08em] text-muted-foreground/60">
            Line comments
          </div>
          {threads.map((t) => (
            <div key={t.id} className="space-y-1 text-[11px]">
              <div className="flex items-center gap-1.5 text-muted-foreground">
                <span className="font-mono">L{t.line}</span>
                {t.resolved ? <span>(resolved)</span> : null}
              </div>
              {t.comments.map((c, idx) => (
                <div key={idx} className="pl-2 border-l border-border/50">
                  <span className="font-medium text-foreground">{c.author}</span>:{" "}
                  <span className="whitespace-pre-wrap text-foreground/90">{c.body}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      ) : null}
      <div className="max-h-72 overflow-auto rounded-md bg-secondary/40 font-mono text-[11px]">
        {parsedLines.map((line, idx) => {
          const prefix =
            line.kind === "add" ? "+" : line.kind === "del" ? "-" : line.kind === "context" ? " " : "";
          const tone =
            line.kind === "hunk"
              ? "text-sky-500 bg-sky-500/5"
              : line.kind === "add"
                ? "text-emerald-600 dark:text-emerald-400 bg-emerald-500/10"
                : line.kind === "del"
                  ? "text-destructive bg-destructive/10"
                  : "text-muted-foreground";
          const rightLine = line.newNo;
          return (
            <div key={idx} className={`group flex hover:bg-accent/40 ${tone}`}>
              <span className="w-10 shrink-0 select-none px-1 text-right text-muted-foreground/50">
                {rightLine ?? ""}
              </span>
              <span className="min-w-0 flex-1 whitespace-pre-wrap break-all px-1">
                {prefix}
                {line.text || " "}
              </span>
              {rightLine ? (
                <button
                  type="button"
                  className="opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100"
                  title="Comment on line"
                  aria-label={`Comment on line ${rightLine}`}
                  onClick={() => setCommentLine(rightLine)}
                >
                  <MessageSquarePlus className="mr-1 size-3.5 text-muted-foreground" />
                </button>
              ) : null}
            </div>
          );
        })}
      </div>
      {commentLine ? (
        <div className="flex flex-col gap-1.5 rounded-md border border-border/60 p-2">
          <div className="text-[11px] text-muted-foreground">Comment on line {commentLine}</div>
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={3}
            className="resize-y rounded-md bg-secondary/70 px-2 py-1.5 text-[12px] outline-none"
            placeholder="Leave a comment"
          />
          <div className="flex gap-1.5">
            <Button
              type="button"
              size="sm"
              className="h-7 text-[11px]"
              disabled={busy || !body.trim()}
              onClick={() => void submit()}
            >
              {busy ? <Loader2 className="size-3.5 animate-spin" /> : null}
              Comment
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 text-[11px]"
              onClick={() => setCommentLine(null)}
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
