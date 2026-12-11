import { useEffect, useState } from "react";
import { Loader2, MessageSquarePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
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

  const reload = async () => {
    setLoading(true);
    setError("");
    try {
      const [diffRes, threadRes, sha] = await Promise.all([
        GetPullRequestDiff(path, number, filePath),
        ListPullRequestThreads(path, number),
        GetPullRequestHeadCommit(path, number),
      ]);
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
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void reload();
  }, [path, number, filePath]);

  const submit = async () => {
    if (!commentLine || !body.trim() || !head) return;
    setBusy(true);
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

  const lines = diff.split("\n");
  let newLine = 0;

  return (
    <div className="flex min-h-0 flex-col gap-2">
      {error ? <p className="text-[11px] text-destructive">{error}</p> : null}
      {threads.length > 0 ? (
        <div className="space-y-1.5 rounded-md border border-border/60 p-2">
          <div className="text-[10px] uppercase tracking-[0.08em] text-muted-foreground/60">
            Line comments
          </div>
          {threads.map((t) => (
            <div key={t.id} className="text-[11px]">
              <span className="text-muted-foreground">L{t.line}</span>{" "}
              {t.comments[0] ? (
                <span>
                  <span className="font-medium">{t.comments[0].author}</span>: {t.comments[0].body}
                </span>
              ) : null}
              {t.resolved ? (
                <span className="ml-1 text-muted-foreground">(resolved)</span>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
      <div className="max-h-64 overflow-auto rounded-md bg-secondary/40 font-mono text-[11px]">
        {lines.map((line, idx) => {
          let gutter = "";
          let tone = "text-muted-foreground";
          let rightLine: number | null = null;
          if (line.startsWith("@@")) {
            const m = /@@ -\d+(?:,\d+)? \+(\d+)/.exec(line);
            if (m) newLine = Number(m[1]) - 1;
            tone = "text-sky-500";
          } else if (line.startsWith("+") && !line.startsWith("+++")) {
            newLine += 1;
            rightLine = newLine;
            gutter = String(newLine);
            tone = "text-emerald-500";
          } else if (line.startsWith("-") && !line.startsWith("---")) {
            tone = "text-destructive";
          } else if (!line.startsWith("diff ") && !line.startsWith("index ") && !line.startsWith("---") && !line.startsWith("+++")) {
            newLine += 1;
            rightLine = newLine;
            gutter = String(newLine);
          }
          return (
            <div key={idx} className="group flex hover:bg-accent/40">
              <span className="w-10 shrink-0 select-none px-1 text-right text-muted-foreground/50">
                {gutter}
              </span>
              <span className={`min-w-0 flex-1 whitespace-pre-wrap break-all px-1 ${tone}`}>{line || " "}</span>
              {rightLine ? (
                <button
                  type="button"
                  className="opacity-0 group-hover:opacity-100"
                  title="Comment on line"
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
            <Button type="button" size="sm" className="h-7 text-[11px]" disabled={busy || !body.trim()} onClick={() => void submit()}>
              {busy ? <Loader2 className="size-3.5 animate-spin" /> : null}
              Comment
            </Button>
            <Button type="button" size="sm" variant="ghost" className="h-7 text-[11px]" onClick={() => setCommentLine(null)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
