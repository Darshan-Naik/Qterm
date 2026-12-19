import { useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Loader2, MessageSquarePlus } from "lucide-react";
import { useQuery } from "qortex-query-react";
import { Button } from "@/components/ui/button";
import { parseDiff, type DiffLine } from "@/features/diff/parseDiff";
import { useDiffHighlight } from "@/features/diff/useDiffHighlight";
import { cn } from "@/lib/utils";
import { CommentPullRequestLine, GetPullRequestDiff } from "../../../wailsjs/go/main/App";
import { anchorOf, placeThreads } from "./diffThreads";
import { TEXTAREA_CLASS } from "./PRComment";
import { PRThread } from "./PRThread";
import { errorText, type PRAct, type PullRequestDetail } from "./types";

const DIFF_LINE_ESTIMATE = 19;

const TONE: Record<DiffLine["kind"], string> = {
  context: "",
  add: "bg-emerald-500/10",
  del: "bg-rose-500/10",
  hunk: "bg-muted/40 text-muted-foreground",
};

const MARK: Record<DiffLine["kind"], string> = { context: " ", add: "+", del: "-", hunk: " " };

function CommentDraft({
  anchor,
  onSubmit,
  onCancel,
}: {
  anchor: { line: number; side: "left" | "right" };
  onSubmit: (body: string) => Promise<boolean>;
  onCancel: () => void;
}) {
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = () => {
    if (!body.trim() || busy) return;
    setBusy(true);
    void onSubmit(body.trim())
      .then((ok) => ok && onCancel())
      .finally(() => setBusy(false));
  };
  return (
    <div className="flex max-w-3xl flex-col gap-1.5 px-3 py-2 font-sans">
      <div className="text-[11px] text-muted-foreground">
        Line {anchor.line}
        {anchor.side === "left" ? " (before)" : ""}
      </div>
      <textarea
        autoFocus
        value={body}
        rows={3}
        placeholder="Comment on this line"
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit();
          if (e.key === "Escape") {
            e.stopPropagation();
            onCancel();
          }
        }}
        className={TEXTAREA_CLASS}
      />
      <div className="flex gap-1.5">
        <Button size="sm" disabled={busy || !body.trim()} onClick={submit}>
          {busy ? <Loader2 className="size-3.5 animate-spin" /> : null}
          Comment
        </Button>
        <Button size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

/**
 * One file of the PR, with its review threads at their lines. Lines are
 * virtualized so large diffs open and scroll smoothly without blocking layout.
 */
export function PRFileDiff({
  path,
  pr,
  filePath,
  act,
}: {
  path: string;
  pr: PullRequestDetail;
  filePath: string;
  act: PRAct;
}) {
  const diffQuery = useQuery(["pr-diff", path, pr.number, pr.headOid, filePath], {
    fetcher: async () => {
      const res = await GetPullRequestDiff(path, pr.number, filePath, pr.headOid);
      if (!res?.ok) throw new Error(res?.error || "Could not load the diff.");
      return res.diff || "";
    },
    staleTime: Infinity,
    persist: false,
  });
  const diff = diffQuery.data ?? "";
  const [draftAt, setDraftAt] = useState<number | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const file = useMemo(() => (diff.trim() ? parseDiff(diff)[0] : undefined), [diff]);
  const lines = useMemo(() => file?.lines ?? [], [file]);
  const binary = !!file?.binary;
  const highlight = useDiffHighlight(filePath, lines, { enabled: true, binary });
  const threads = useMemo(() => pr.threads.filter((t) => t.path === filePath), [pr.threads, filePath]);
  const { after, unplaced } = useMemo(() => placeThreads(lines, threads), [lines, threads]);
  const canComment = pr.state === "open" || pr.state === "draft";

  const virtualizer = useVirtualizer({
    count: binary ? 0 : lines.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (index) => {
      if (after.has(index) || draftAt === index) return 140;
      return DIFF_LINE_ESTIMATE;
    },
    overscan: 30,
  });

  if (diffQuery.data === undefined) {
    return diffQuery.error ? (
      <p className="py-6 text-center text-[11.5px] text-destructive">{errorText(diffQuery.error)}</p>
    ) : (
      <div className="flex items-center justify-center gap-2 py-8 text-xs text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Loading diff
      </div>
    );
  }

  const threadBlock = (id: string) => {
    const t = threads.find((x) => x.id === id);
    return t ? (
      <div key={t.id} className="max-w-3xl px-3 py-1.5 font-sans">
        <PRThread path={path} number={pr.number} thread={t} act={act} inline />
      </div>
    ) : null;
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-md border border-border/60">
      {unplaced.length > 0 ? (
        <div className="max-h-40 shrink-0 overflow-y-auto border-b border-border/40 bg-muted/30 py-1">
          <div className="px-3 pt-1 text-[10.5px] text-muted-foreground">On lines that have since changed</div>
          {unplaced.map((t) => threadBlock(t.id))}
        </div>
      ) : null}
      {binary ? (
        <p className="px-3 py-3 text-xs text-muted-foreground">Binary file not shown.</p>
      ) : lines.length === 0 ? (
        <p className="px-3 py-3 text-xs text-muted-foreground">No content changes.</p>
      ) : (
        <div ref={scrollRef} className="selectable min-h-0 flex-1 overflow-auto font-mono text-[11.5px] leading-[1.55]">
          <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
            {virtualizer.getVirtualItems().map((vItem) => {
              const i = vItem.index;
              const line = lines[i];
              if (!line) return null;
              const anchor = canComment ? anchorOf(line) : null;
              const here = after.get(i);
              const drafting = draftAt === i && anchor;
              return (
                <div
                  key={i}
                  data-index={i}
                  ref={virtualizer.measureElement}
                  className="absolute left-0 top-0 w-full"
                  style={{ transform: `translateY(${vItem.start}px)` }}
                >
                  <div className={cn("group flex", TONE[line.kind])}>
                    <span className="w-10 shrink-0 select-none pr-2 text-right tabular-nums text-muted-foreground/60">
                      {line.oldNo ?? ""}
                    </span>
                    <span className="w-10 shrink-0 select-none pr-2 text-right tabular-nums text-muted-foreground/60">
                      {line.newNo ?? ""}
                    </span>
                    <span
                      className={cn(
                        "w-4 shrink-0 select-none text-center",
                        line.kind === "add" && "text-emerald-500",
                        line.kind === "del" && "text-rose-500"
                      )}
                    >
                      {MARK[line.kind]}
                    </span>
                    {highlight?.has(i) ? (
                      <span
                        className="min-w-0 flex-1 whitespace-pre-wrap break-all pr-1"
                        dangerouslySetInnerHTML={{ __html: highlight.get(i) || " " }}
                      />
                    ) : (
                      <span className="min-w-0 flex-1 whitespace-pre-wrap break-all pr-1">{line.text || " "}</span>
                    )}
                    {anchor ? (
                      <button
                        type="button"
                        aria-label={`Comment on line ${anchor.line}`}
                        onClick={() => setDraftAt(i)}
                        className="mr-1 shrink-0 cursor-pointer opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100"
                      >
                        <MessageSquarePlus className="size-3.5 text-muted-foreground hover:text-foreground" />
                      </button>
                    ) : null}
                  </div>
                  {here || drafting ? (
                    <div className="border-y border-border/40 bg-muted/30">
                      {here?.map((t) => threadBlock(t.id))}
                      {drafting && anchor ? (
                        <CommentDraft
                          anchor={anchor}
                          onCancel={() => setDraftAt(null)}
                          onSubmit={(body) =>
                            act("Comment posted", () =>
                              CommentPullRequestLine(
                                path,
                                pr.number,
                                { commitId: pr.headOid, path: filePath, line: anchor.line, side: anchor.side },
                                body
                              )
                            )
                          }
                        />
                      ) : null}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
