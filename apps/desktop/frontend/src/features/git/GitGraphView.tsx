import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { GetGitGraph } from "../../../wailsjs/go/main/App";
import { buildGraphRows, GRAPH_LANE_COLORS } from "./graphLayout";
import type { GitGraphCommit } from "./types";

function asCommits(raw: unknown): GitGraphCommit[] {
  const g = (raw || {}) as { commits?: unknown };
  if (!Array.isArray(g.commits)) return [];
  return g.commits.map((item) => {
    const c = (item || {}) as Record<string, unknown>;
    return {
      hash: String(c.hash || ""),
      shortHash: String(c.shortHash || ""),
      author: String(c.author || ""),
      email: String(c.email || ""),
      ts: Number(c.ts) || 0,
      subject: String(c.subject || ""),
      parents: Array.isArray(c.parents) ? c.parents.map(String) : [],
      refs: Array.isArray(c.refs)
        ? c.refs.map((r) => {
            const ref = (r || {}) as Record<string, unknown>;
            return { name: String(ref.name || ""), kind: String(ref.kind || "other") };
          })
        : [],
    };
  });
}

export function GitGraphView({
  path,
  onBack,
}: {
  path: string;
  onBack: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [commits, setCommits] = useState<GitGraphCommit[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    void (async () => {
      try {
        const raw = await GetGitGraph(path, 80);
        if (!alive) return;
        setCommits(asCommits(raw));
      } catch (err) {
        if (alive) {
          setCommits([]);
          setError(err instanceof Error ? err.message : String(err));
        }
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [path]);

  const rows = useMemo(() => buildGraphRows(commits), [commits]);

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-sidebar">
      <div className="flex shrink-0 items-center gap-1 border-b border-sidebar-border/80 px-2 py-1.5">
        <Button type="button" size="icon" variant="ghost" className="size-7" onClick={onBack}>
          <ArrowLeft className="size-3.5" />
        </Button>
        <span className="text-[13px] font-medium">History</span>
      </div>
      {error ? (
        <div className="px-3 py-2 text-[11px] text-destructive">{error}</div>
      ) : null}
      {loading ? (
        <div className="flex flex-1 items-center justify-center gap-2 text-[12px] text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          Loading…
        </div>
      ) : rows.length === 0 ? (
        <div className="flex flex-1 items-center justify-center px-4 text-center text-[12px] text-muted-foreground">
          No commits yet.
        </div>
      ) : (
        <ul className="min-h-0 flex-1 overflow-auto px-2 py-1">
          {rows.map((row) => {
            const laneW = Math.max(row.width, 1) * 12 + 8;
            const color = GRAPH_LANE_COLORS[row.color % GRAPH_LANE_COLORS.length];
            return (
              <li key={row.commit.hash} className="flex min-w-0 items-center gap-2 py-1">
                <svg width={laneW} height={22} className="shrink-0">
                  {row.through.map((t) => (
                    <line
                      key={`t-${t.column}`}
                      x1={8 + t.column * 12}
                      y1={0}
                      x2={8 + t.column * 12}
                      y2={22}
                      stroke={GRAPH_LANE_COLORS[t.color % GRAPH_LANE_COLORS.length]}
                      strokeWidth={1.5}
                      opacity={0.7}
                    />
                  ))}
                  {row.incoming.map((e, i) => (
                    <path
                      key={`i-${i}`}
                      d={`M ${8 + e.from * 12} 0 C ${8 + e.from * 12} 11, ${8 + e.to * 12} 11, ${8 + e.to * 12} 11`}
                      fill="none"
                      stroke={GRAPH_LANE_COLORS[e.color % GRAPH_LANE_COLORS.length]}
                      strokeWidth={1.5}
                      opacity={0.8}
                    />
                  ))}
                  {row.outgoing.map((e, i) => (
                    <path
                      key={`o-${i}`}
                      d={`M ${8 + e.from * 12} 11 C ${8 + e.from * 12} 22, ${8 + e.to * 12} 22, ${8 + e.to * 12} 22`}
                      fill="none"
                      stroke={GRAPH_LANE_COLORS[e.color % GRAPH_LANE_COLORS.length]}
                      strokeWidth={1.5}
                      opacity={0.8}
                    />
                  ))}
                  <circle cx={8 + row.column * 12} cy={11} r={3.5} fill={color} />
                </svg>
                <button
                  type="button"
                  title="Copy commit hash"
                  className="min-w-0 flex-1 rounded px-1 py-0.5 text-left hover:bg-accent/50"
                  onClick={() => {
                    void navigator.clipboard
                      ?.writeText(row.commit.hash)
                      .then(() => toast.message(`Copied ${row.commit.shortHash}`));
                  }}
                >
                  <div className="truncate text-[12px]">{row.commit.subject || "(no subject)"}</div>
                  <div className="flex min-w-0 items-center gap-1.5 text-[10px] text-muted-foreground">
                    <span className="font-mono">{row.commit.shortHash}</span>
                    <span className="truncate">{row.commit.author}</span>
                    {row.commit.refs.slice(0, 2).map((r) => (
                      <span
                        key={r.name}
                        className={cn(
                          "truncate rounded px-1 py-px",
                          r.kind === "local" && "bg-sky-500/15 text-sky-600 dark:text-sky-400",
                          r.kind === "remote" && "bg-muted text-muted-foreground",
                          r.kind === "tag" && "bg-amber-500/15 text-amber-700 dark:text-amber-400"
                        )}
                      >
                        {r.name}
                      </span>
                    ))}
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
