import { useCallback, useEffect, useState } from "react";
import {
  ExternalLink,
  GitPullRequest,
  Loader2,
  RefreshCw,
  Send,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { confirm } from "@/lib/confirm";
import { BrowserOpenURL } from "../../../wailsjs/runtime/runtime";
import {
  CommentPullRequest,
  CreatePullRequest,
  GetPullRequestDetail,
  ListPullRequests,
  LookupPullRequest,
  MarkPullRequestReady,
  MergePullRequest,
  ReviewPullRequest,
} from "../../../wailsjs/go/main/App";
import {
  asDetail,
  asSummary,
  checksTone,
  STATE_LABEL,
  stateTone,
  type PullRequestDetail,
  type PullRequestListItem,
  type PullRequestSummary,
} from "./types";
import { PRFileDiff } from "./PRFileDiff";

type Tab = "conversation" | "files" | "list" | "create";

export function PullRequestPanel({
  open,
  onOpenChange,
  path,
  projectName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  path: string;
  projectName: string;
}) {
  const [tab, setTab] = useState<Tab>("conversation");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [available, setAvailable] = useState(true);
  const [current, setCurrent] = useState<PullRequestSummary | null>(null);
  const [detail, setDetail] = useState<PullRequestDetail | null>(null);
  const [list, setList] = useState<PullRequestListItem[]>([]);
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [listState, setListState] = useState<"open" | "closed">("open");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [createTitle, setCreateTitle] = useState("");
  const [createBody, setCreateBody] = useState("");
  const [createDraft, setCreateDraft] = useState(false);
  const [selectedFile, setSelectedFile] = useState<string | null>(null);

  const loadLookup = useCallback(async () => {
    if (!path) return;
    setLoading(true);
    setError("");
    try {
      const lookup = await LookupPullRequest(path);
      setAvailable(!!lookup?.available);
      const pr = asSummary(lookup?.pr);
      setCurrent(pr);
      setSelectedFile(null);
      if (pr) {
        const res = await GetPullRequestDetail(path, pr.number);
        if (res?.ok) {
          setDetail(asDetail(res.pr));
          setTab("conversation");
        } else {
          setDetail(null);
          setError(res?.error || "Could not load pull request");
        }
      } else {
        setDetail(null);
        setTab(lookup?.available ? "create" : "list");
      }
    } catch (err) {
      setAvailable(false);
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [path]);

  const loadList = useCallback(async (overrideQuery?: string) => {
    if (!path) return;
    setLoading(true);
    setError("");
    try {
      const q = overrideQuery !== undefined ? overrideQuery : debouncedQuery;
      const res = await ListPullRequests(path, q, listState);
      setAvailable(!!res?.available);
      const items = Array.isArray(res?.prs)
        ? res.prs.map((p) => {
            const s = asSummary(p);
            const r = (p || {}) as unknown as Record<string, unknown>;
            return {
              ...(s || {
                number: 0,
                title: "",
                url: "",
                state: "",
                checks: "none",
                headRefName: "",
                baseRefName: "",
              }),
              author: String(r.author || ""),
              updatedAt: String(r.updatedAt || ""),
            };
          })
        : [];
      setList(items.filter((i) => i.number > 0));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [path, debouncedQuery, listState]);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQuery(query), 300);
    return () => window.clearTimeout(t);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    void loadLookup();
  }, [open, loadLookup]);

  useEffect(() => {
    if (!open || tab !== "list") return;
    void loadList();
  }, [open, tab, loadList]);

  const openDetail = async (number: number) => {
    setLoading(true);
    setError("");
    setSelectedFile(null);
    try {
      const res = await GetPullRequestDetail(path, number);
      if (!res?.ok) {
        setError(res?.error || "Could not load pull request");
        return;
      }
      const d = asDetail(res.pr);
      setDetail(d);
      setCurrent(d);
      setTab("conversation");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  const act = async (fn: () => Promise<{ ok?: boolean; error?: string; url?: string }>) => {
    setBusy(true);
    setError("");
    try {
      const res = await fn();
      if (!res?.ok) {
        setError(res?.error || "GitHub rejected that");
        return null;
      }
      return res;
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      return null;
    } finally {
      setBusy(false);
    }
  };

  const submitComment = async () => {
    if (!detail || !comment.trim()) return;
    const ok = await act(() => CommentPullRequest(path, detail.number, comment.trim()));
    if (ok) {
      setComment("");
      await openDetail(detail.number);
    }
  };

  const create = async () => {
    if (!createTitle.trim()) return;
    const res = await act(() =>
      CreatePullRequest(path, {
        title: createTitle.trim(),
        body: createBody,
        base: "",
        draft: createDraft,
      })
    );
    if (res) {
      setCreateTitle("");
      setCreateBody("");
      setCreateDraft(false);
      await loadLookup();
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        size="xl"
        className="flex max-h-[min(85vh,42rem)] w-[min(40rem,calc(100vw-2rem))] max-w-none flex-col gap-0 overflow-hidden p-0"
        showClose
      >
        <DialogHeader className="shrink-0 border-b border-border/70 px-4 py-3">
          <div className="flex items-center gap-2 pr-8">
            <GitPullRequest className="size-4 text-muted-foreground" />
            <DialogTitle className="text-[14px]">Pull requests</DialogTitle>
            <DialogDescription className="sr-only">
              Pull requests for {projectName}
            </DialogDescription>
            <div className="ml-auto flex items-center gap-1">
              <button
                type="button"
                aria-label="Refresh"
                className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
                onClick={() => void (tab === "list" ? loadList(query) : loadLookup())}
              >
                <RefreshCw className={cn("size-3.5", loading && "animate-spin")} />
              </button>
              {detail?.url ? (
                <button
                  type="button"
                  aria-label="Open in browser"
                  className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
                  onClick={() => BrowserOpenURL(detail.url)}
                >
                  <ExternalLink className="size-3.5" />
                </button>
              ) : null}
            </div>
          </div>
          <div className="mt-2 flex gap-3 text-xs">
            {(
              [
                ["conversation", "Conversation"],
                ["files", "Files"],
                ["list", "All"],
                ["create", "Create"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={cn(
                  "border-b-2 pb-1 transition-colors",
                  tab === id
                    ? "border-primary font-medium text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </DialogHeader>

        {error ? (
          <div className="shrink-0 border-b border-destructive/30 bg-destructive/10 px-4 py-2 text-[11.5px] text-destructive">
            {error}
          </div>
        ) : null}

        <div className="min-h-0 flex-1 overflow-auto px-4 py-3">
          {!available && !loading ? (
            <p className="py-8 text-center text-xs text-muted-foreground">
              Pull requests need the GitHub CLI signed in with a GitHub remote.
            </p>
          ) : loading && !detail && tab !== "list" && tab !== "create" ? (
            <div className="flex items-center justify-center gap-2 py-12 text-xs text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              Loading…
            </div>
          ) : tab === "list" ? (
            <div className="flex flex-col gap-2">
              <div className="flex gap-2">
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={`Search ${listState} PRs`}
                  className="h-8 min-w-0 flex-1 rounded-md bg-secondary/70 px-2.5 text-[13px] outline-none"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void loadList(query);
                  }}
                />
                <Button type="button" size="sm" variant="ghost" onClick={() => void loadList(query)}>
                  Search
                </Button>
              </div>
              <div className="flex gap-1">
                {(["open", "closed"] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setListState(s)}
                    className={cn(
                      "rounded-md px-2 py-1 text-[11px] capitalize",
                      listState === s ? "bg-accent text-foreground" : "text-muted-foreground"
                    )}
                  >
                    {s}
                  </button>
                ))}
              </div>
              {loading && list.length === 0 ? (
                <div className="flex items-center justify-center gap-2 py-8 text-xs text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" />
                  Loading…
                </div>
              ) : list.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted-foreground">No pull requests.</p>
              ) : (
                list.map((pr) => (
                  <button
                    key={pr.number}
                    type="button"
                    className="flex w-full flex-col gap-0.5 rounded-md px-2 py-2 text-left hover:bg-accent"
                    onClick={() => void openDetail(pr.number)}
                  >
                    <span className="truncate text-[13px] font-medium">
                      {pr.title}{" "}
                      <span className="font-normal text-muted-foreground">#{pr.number}</span>
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      <span className={stateTone(pr.state)}>{STATE_LABEL[pr.state] || pr.state}</span>
                      {" · "}
                      {pr.author}
                      {" · "}
                      <span className={checksTone(pr.checks)}>{pr.checks}</span>
                    </span>
                  </button>
                ))
              )}
            </div>
          ) : tab === "create" ? (
            <div className="flex flex-col gap-3">
              {current ? (
                <p className="text-xs text-muted-foreground">
                  This branch already has{" "}
                  <button
                    type="button"
                    className="underline"
                    onClick={() => void openDetail(current.number)}
                  >
                    #{current.number}
                  </button>
                  .
                </p>
              ) : null}
              <input
                value={createTitle}
                onChange={(e) => setCreateTitle(e.target.value)}
                placeholder="Title"
                className="h-8 rounded-md bg-secondary/70 px-2.5 text-[13px] outline-none"
              />
              <textarea
                value={createBody}
                onChange={(e) => setCreateBody(e.target.value)}
                placeholder="Description"
                rows={6}
                className="resize-y rounded-md border border-input bg-transparent p-2 text-[13px] outline-none"
              />
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={createDraft}
                  onChange={(e) => setCreateDraft(e.target.checked)}
                />
                Create as draft
              </label>
              <Button
                type="button"
                size="sm"
                disabled={busy || !createTitle.trim()}
                onClick={() => void create()}
              >
                {busy ? <Loader2 className="size-3.5 animate-spin" /> : null}
                Create pull request
              </Button>
            </div>
          ) : !detail ? (
            <div className="flex flex-col items-center gap-3 py-10 text-center">
              <p className="text-xs text-muted-foreground">No pull request for this branch yet.</p>
              <Button type="button" size="sm" onClick={() => setTab("create")}>
                Create one
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setTab("list")}>
                Browse all
              </Button>
            </div>
          ) : tab === "files" ? (
            <div className="flex flex-col gap-1">
              <p className="mb-2 text-[11px] text-muted-foreground">
                <span className="text-emerald-500">+{detail.additions}</span>{" "}
                <span className="text-destructive">−{detail.deletions}</span>
              </p>
              {selectedFile ? (
                <div className="mb-2 flex flex-col gap-2">
                  <button
                    type="button"
                    className="self-start text-[11px] text-muted-foreground hover:text-foreground"
                    onClick={() => setSelectedFile(null)}
                  >
                    ← {selectedFile}
                  </button>
                  <PRFileDiff path={path} number={detail.number} filePath={selectedFile} />
                </div>
              ) : null}
              {detail.files.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted-foreground">No files listed.</p>
              ) : (
                detail.files.map((f) => (
                  <button
                    key={f.path}
                    type="button"
                    className="flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12px] hover:bg-accent"
                    onClick={() => setSelectedFile(f.path)}
                  >
                    <span className="min-w-0 flex-1 truncate font-mono">{f.path}</span>
                    <span className="tabular-nums text-emerald-500">+{f.additions}</span>
                    <span className="tabular-nums text-destructive">−{f.deletions}</span>
                  </button>
                ))
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <header className="flex flex-col gap-1">
                <h2 className="text-[15px] font-semibold leading-snug">
                  {detail.title}{" "}
                  <span className="font-normal text-muted-foreground">#{detail.number}</span>
                </h2>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
                  <span className={cn("font-medium", stateTone(detail.state))}>
                    {STATE_LABEL[detail.state] || detail.state}
                  </span>
                  <span>{detail.author}</span>
                  <span className="font-mono">
                    {detail.headRefName} → {detail.baseRefName}
                  </span>
                  <span className={checksTone(detail.checks)}>checks: {detail.checks}</span>
                </div>
                {detail.labels.length > 0 ? (
                  <div className="flex flex-wrap gap-1 pt-1">
                    {detail.labels.map((label) => (
                      <span
                        key={label}
                        className="rounded-full border border-border/60 px-1.5 py-px text-[10.5px]"
                      >
                        {label}
                      </span>
                    ))}
                  </div>
                ) : null}
              </header>

              {detail.body ? (
                <section className="whitespace-pre-wrap rounded-md bg-muted/40 px-3 py-2 text-[12px] leading-relaxed">
                  {detail.body}
                </section>
              ) : null}

              {detail.checkList.length > 0 ? (
                <section className="flex flex-col gap-1">
                  <h3 className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                    Checks
                  </h3>
                  {detail.checkList.map((c, i) => (
                    <div key={`${c.name}-${i}`} className="flex items-center gap-2 text-[12px]">
                      <span className={cn("tabular-nums", checksTone(c.status))}>{c.status}</span>
                      <span className="min-w-0 truncate">{c.name}</span>
                    </div>
                  ))}
                </section>
              ) : null}

              {detail.reviews.length > 0 ? (
                <section className="flex flex-col gap-2">
                  <h3 className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                    Reviews
                  </h3>
                  {detail.reviews.map((r) => (
                    <div key={r.id} className="rounded-md border border-border/60 px-2.5 py-2">
                      <div className="text-[11px] text-muted-foreground">
                        {r.author} · {r.state}
                      </div>
                      {r.body ? (
                        <p className="mt-1 whitespace-pre-wrap text-[12px]">{r.body}</p>
                      ) : null}
                    </div>
                  ))}
                </section>
              ) : null}

              {detail.comments.length > 0 ? (
                <section className="flex flex-col gap-2">
                  <h3 className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                    Conversation
                  </h3>
                  {detail.comments.map((c) => (
                    <div key={c.id} className="rounded-md border border-border/60 px-2.5 py-2">
                      <div className="text-[11px] text-muted-foreground">{c.author}</div>
                      <p className="mt-1 whitespace-pre-wrap text-[12px]">{c.body}</p>
                    </div>
                  ))}
                </section>
              ) : null}

              <div className="flex flex-col gap-2 border-t border-border/60 pt-3">
                <textarea
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Leave a comment"
                  rows={3}
                  className="resize-y rounded-md border border-input bg-transparent p-2 text-[13px] outline-none"
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy || !comment.trim()}
                    onClick={() => void submitComment()}
                  >
                    <Send className="size-3.5" />
                    Comment
                  </Button>
                  {!detail.viewerIsAuthor ? (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        onClick={() =>
                          void act(() => ReviewPullRequest(path, detail.number, "approve", "")).then(
                            (ok) => ok && openDetail(detail.number)
                          )
                        }
                      >
                        Approve
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={busy || !comment.trim()}
                        title={!comment.trim() ? "Write a comment explaining the requested changes first" : undefined}
                        onClick={() => {
                          if (!comment.trim()) return;
                          void act(() =>
                            ReviewPullRequest(path, detail.number, "request-changes", comment.trim())
                          ).then((ok) => {
                            if (ok) {
                              setComment("");
                              return openDetail(detail.number);
                            }
                            return undefined;
                          });
                        }}
                      >
                        Request changes
                      </Button>
                    </>
                  ) : null}
                  {detail.state === "draft" ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() =>
                        void act(() => MarkPullRequestReady(path, detail.number)).then(
                          (ok) => ok && openDetail(detail.number)
                        )
                      }
                    >
                      Mark ready
                    </Button>
                  ) : null}
                  {detail.state === "open" ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busy || !!detail.mergeBlockReason}
                      title={detail.mergeBlockReason || "Squash merge this pull request"}
                      onClick={async () => {
                        const ok = await confirm({
                          title: `Squash merge #${detail.number}?`,
                          description: `This will squash and merge “${detail.title}” into ${detail.baseRefName}.`,
                          confirmLabel: "Squash merge",
                        });
                        if (!ok) return;
                        const merged = await act(() => MergePullRequest(path, detail.number, "squash"));
                        if (merged) await openDetail(detail.number);
                      }}
                    >
                      Squash merge
                    </Button>
                  ) : null}
                </div>
                {detail.mergeBlockReason ? (
                  <p className="text-[11px] text-muted-foreground">{detail.mergeBlockReason}</p>
                ) : null}
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
