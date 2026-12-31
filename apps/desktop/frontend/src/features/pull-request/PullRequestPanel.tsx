import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { motion } from "motion/react";
import { AppWindow, Bot, CircleAlert, ExternalLink, GitPullRequest, RefreshCw } from "lucide-react";
import { follow } from "@/lib/motion";
import { toast } from "sonner";
import { AgentTargetPicker, findProjectIdForPath, useAgentTarget } from "@/components/agent/AgentTargetPicker";
import { Button } from "@/components/ui/button";
import { DelayedLoading } from "@/components/ui/delayed-loading";
import { EmptyState } from "@/components/ui/empty-state";
import { FindBar } from "@/components/ui/find-bar";
import { IconButton } from "@/components/ui/icon-button";
import { openWebLink } from "@/features/browser/openLink";
import { useChatFind } from "@/features/chat/useChatFind";
import { DiffCounts } from "@/features/diff/DiffCounts";
import { registerFindHandler } from "@/lib/findController";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";
import { deliverBriefToTarget, sendBriefToAgent, type BriefKind } from "./agentBrief";
import { openPullRequestTab } from "./openPullRequest";
import { PRCheckLog } from "./PRCheckLog";
import { PRConversation } from "./PRConversation";
import { PRCreate } from "./PRCreate";
import { PRFiles, type PRFileFocus } from "./PRFiles";
import { PRList } from "./PRList";
import { PRStateIcon } from "./PRStateIcon";
import {
  invalidatePullRequest,
  notifyPullRequestsChanged,
  refreshPullRequest,
  usePullRequestDetail,
  usePullRequestLookup,
  usePullRequestPolling,
} from "./queries";
import { formatQueuedThreadsBrief, PRThreadQueueContext } from "./threadQueue";
import { errorText, type PRAct, type PullRequestCheck } from "./types";

type Tab = "conversation" | "files" | "list" | "create";

/**
 * A pull request, in a tab or a window of its own: its conversation and its
 * files. Without a number it is the checked-out branch's, beside every other
 * one and the form for a new one. It opens on its last answer and refreshes
 * behind it.
 */
export function PullRequestPanel({
  projectId,
  path,
  number: ownNumber,
  shown = true,
  isFront,
  onOpenWindow,
}: {
  projectId: string;
  path: string;
  number?: number;
  /** False while another tab is in front of it: it stays as it was, without polling. */
  shown?: boolean;
  /** Whether ⌘F is for this pull request: other tabs may be open beside it. */
  isFront?: () => boolean;
  /** Moves it to a window of its own; absent where it already is. */
  onOpenWindow?: () => void;
}) {
  const [tab, setTab] = useState<Tab>("conversation");
  const indicatorId = useId();
  const [file, setFile] = useState<PRFileFocus | null>(null);
  const [logCheck, setLogCheck] = useState<PullRequestCheck | null>(null);
  const [writes, setWrites] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [findFocus, setFindFocus] = useState(0);
  const [queuedThreadIds, setQueuedThreadIds] = useState<Set<string>>(() => new Set());
  // What is in front: the find looks through that and nothing behind it.
  const front = logCheck ? "log" : tab;
  const frontRef = useMemo(() => ({ key: front, current: null as HTMLDivElement | null }), [front]);
  const find = useChatFind(frontRef, findOpen, undefined, shown);
  const projects = useUI((s) => s.projects);
  const repoProjectId = useMemo(() => findProjectIdForPath(projects, path), [projects, path]);
  const agentTarget = useAgentTarget(repoProjectId);

  const isFrontRef = useRef(isFront);
  isFrontRef.current = isFront;
  useEffect(
    () =>
      registerFindHandler(
        "editor",
        () => {
          setFindOpen(true);
          setFindFocus((n) => n + 1);
          return true;
        },
        () => isFrontRef.current?.() ?? true
      ),
    []
  );

  const lookup = usePullRequestLookup(path, true);
  const branchPR = lookup.data?.pr ?? null;
  const number = ownNumber ?? branchPR?.number ?? null;
  const detail = usePullRequestDetail(path, number, true);
  const pr = detail.data && detail.data.number === number ? detail.data : null;
  usePullRequestPolling(path, number, shown);

  // Reset queued review threads when switching repo or PR.
  useEffect(() => {
    setQueuedThreadIds(new Set());
  }, [path, number]);

  // Drop queued IDs that disappear after a refresh.
  useEffect(() => {
    if (!pr) return;
    setQueuedThreadIds((prev) => {
      if (prev.size === 0) return prev;
      const valid = new Set(pr.threads.map((t) => t.id));
      const next = new Set([...prev].filter((id) => valid.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [pr]);

  const toggleThreadQueue = useCallback((threadId: string) => {
    setQueuedThreadIds((prev) => {
      const next = new Set(prev);
      if (next.has(threadId)) next.delete(threadId);
      else next.add(threadId);
      return next;
    });
  }, []);

  const canQueueThreads = !!pr && (pr.state === "open" || pr.state === "draft");
  const queuedThreads = useMemo(
    () => (pr ? pr.threads.filter((t) => queuedThreadIds.has(t.id)) : []),
    [pr, queuedThreadIds]
  );
  const threadQueueValue = useMemo(
    () => ({ queuedIds: queuedThreadIds, canQueue: canQueueThreads, toggleThread: toggleThreadQueue }),
    [queuedThreadIds, canQueueThreads, toggleThreadQueue]
  );

  const sendQueuedThreads = async () => {
    if (!pr || queuedThreads.length === 0) return;
    setWrites((n) => n + 1);
    try {
      const text = formatQueuedThreadsBrief(pr, queuedThreads);
      const destination = await deliverBriefToTarget(text, {
        sessionId: agentTarget.target,
        projectId: agentTarget.targetProjectId,
        cwd: path,
      });
      if (!destination) return;
      const count = queuedThreads.length;
      toast.success(
        `Sent ${count} review ${count === 1 ? "conversation" : "conversations"} to ${destination.name}`
      );
      setQueuedThreadIds(new Set());
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setWrites((n) => n - 1);
    }
  };

  // A branch with no PR opens on the form; one with a PR on its conversation.
  useEffect(() => {
    if (ownNumber || !lookup.data) return;
    if (lookup.data.available && !lookup.data.pr && tab === "conversation") setTab("create");
  }, [ownNumber, lookup.data, tab]);

  const showBranchPR = () => {
    setFile(null);
    setLogCheck(null);
    setTab("conversation");
  };
  const openOther = (n: number) => {
    if (n === branchPR?.number) showBranchPR();
    else openPullRequestTab({ projectId, repoPath: path, number: n });
  };

  const act = useCallback<PRAct>(
    async (success, run) => {
      setWrites((n) => n + 1);
      try {
        const res = await run();
        if (!res?.ok) {
          toast.error(res?.error || "GitHub rejected that.");
          return false;
        }
        if (res.note) toast.warning(res.note);
        else if (success) toast.success(success);
        invalidatePullRequest(path, number);
        notifyPullRequestsChanged();
        return true;
      } catch (err) {
        toast.error(err instanceof Error ? err.message : String(err));
        return false;
      } finally {
        setWrites((n) => n - 1);
      }
    },
    [path, number]
  );

  const brief = async (kind: BriefKind) => {
    if (!number) return;
    setWrites((n) => n + 1);
    try {
      await sendBriefToAgent(path, number, kind, {
        sessionId: agentTarget.target,
        projectId: agentTarget.targetProjectId,
        cwd: path,
      });
    } finally {
      setWrites((n) => n - 1);
    }
  };

  const refresh = async () => {
    setRefreshing(true);
    try {
      await refreshPullRequest(path, number);
    } finally {
      setRefreshing(false);
    }
  };

  const unresolved = pr ? pr.threads.filter((t) => !t.resolved).length : 0;
  const unavailable = lookup.data && !lookup.data.available ? lookup.data.reason || "Pull requests are unavailable." : "";
  const loading = refreshing || detail.isFetching || lookup.isFetching;
  const tabs: [Tab, string, number | null][] = [
    ...(pr
      ? ([
          ["conversation", "Conversation", pr.comments.length + pr.threads.length],
          ["files", "Files", pr.files.length],
        ] satisfies [Tab, string, number][])
      : []),
    ...(ownNumber
      ? []
      : ([
          ["list", "All", null],
          ["create", "New", null],
        ] satisfies [Tab, string, null][])),
  ];

  let body: ReactNode = null;
  const again = { id: "retry", label: "Try again", onClick: () => void refresh(), primary: true };
  if (unavailable) {
    body = <EmptyState icon={GitPullRequest} title="Pull requests aren’t available" description={unavailable} actions={[again]} />;
  } else if (tab === "list") {
    body = <PRList path={path} onOpen={openOther} />;
  } else if (tab === "create") {
    body =
      branchPR ? (
        <EmptyState
          icon={GitPullRequest}
          title={`This branch already has #${branchPR.number}`}
          actions={[{ id: "open", label: "Open it", onClick: showBranchPR, primary: true }]}
        />
      ) : (
        <PRCreate
          path={path}
          onCreated={() => {
            toast.success("Pull request created");
            invalidatePullRequest(path, null);
            notifyPullRequestsChanged();
            showBranchPR();
          }}
        />
      );
  } else if (!pr) {
    body =
      detail.error && number ? (
        <EmptyState
          icon={CircleAlert}
          title="Couldn’t load the pull request"
          description={errorText(detail.error)}
          actions={[again]}
        />
      ) : !number && lookup.data ? (
        <EmptyState
          icon={GitPullRequest}
          title="No pull request for this branch"
          actions={[
            { id: "new", label: "New pull request", onClick: () => setTab("create"), primary: true },
            { id: "all", label: "Browse all", onClick: () => setTab("list") },
          ]}
        />
      ) : (
        <DelayedLoading label="Loading the pull request…" />
      );
  }

  // Once opened, the files stay as they are left behind the conversation.
  const filesOpened = useRef(0);
  if (tab === "files" && pr) filesOpened.current = pr.number;
  const paneProps = (id: Tab | "log", className: string) => ({
    ref: id === front ? frontRef : undefined,
    className: cn("absolute inset-0", className, id !== front && "invisible"),
  });

  return (
    <div tabIndex={-1} data-tab-focus="" className="flex size-full min-h-0 min-w-0 flex-col bg-background outline-none">
      <div className="shrink-0 border-b border-border/70 px-4 pt-2.5">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2">
          {pr ? <PRStateIcon state={pr.state} className="size-4" /> : <GitPullRequest className="size-4 text-muted-foreground" />}
          <h2 className="min-w-32 select-text flex-1 truncate text-sm font-medium">
            {pr ? `#${pr.number} ${pr.title}` : ownNumber ? `Pull request #${ownNumber}` : "Pull requests"}
          </h2>
          <div className="ml-auto flex shrink-0 items-center gap-0.5">
            {pr ? (
              <AgentTargetPicker
                candidates={agentTarget.candidates}
                target={agentTarget.target}
                onChange={agentTarget.setTarget}
                projectId={agentTarget.targetProjectId}
                onProjectChange={agentTarget.setTargetProjectId}
                label="Send PR briefs to"
                disabled={writes > 0}
              />
            ) : null}
            <IconButton size="md" label="Refresh" onClick={() => void refresh()}>
              <RefreshCw className={cn(loading && "animate-spin")} />
            </IconButton>
            {pr?.url ? (
              <IconButton size="md" label="Open on GitHub" onClick={(e) => openWebLink(pr.url, e)}>
                <ExternalLink />
              </IconButton>
            ) : null}
            {onOpenWindow ? (
              <IconButton size="md" label="Open in window" onClick={onOpenWindow}>
                <AppWindow />
              </IconButton>
            ) : null}
          </div>
        </div>
        <div role="tablist" className="mt-2 flex gap-4 text-xs">
          {tabs.map(([id, label, count]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => {
                setLogCheck(null);
                setFile(null);
                setTab(id);
              }}
              className={cn(
                "relative -mb-px inline-flex cursor-pointer items-center gap-1.5 pb-1.5 transition-colors",
                tab === id
                  ? "font-medium text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {label}
              {count ? (
                <span className="rounded-full bg-muted px-1.5 text-meta tabular-nums text-muted-foreground">{count}</span>
              ) : null}
              {tab === id ? (
                <motion.span
                  layoutId={`pr-tab-${indicatorId}`}
                  transition={follow}
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-primary"
                  aria-hidden
                />
              ) : null}
            </button>
          ))}
          {pr ? (
            <span className="ml-auto flex min-w-0 items-center gap-2 pb-1.5 text-meta">
              {unresolved > 0 ? <span className="truncate text-status-waiting">{unresolved} unresolved</span> : null}
              <DiffCounts additions={pr.additions} deletions={pr.deletions} />
            </span>
          ) : null}
        </div>
      </div>

      {pr && detail.error && !logCheck ? (
        <div className="shrink-0 border-b border-border/60 bg-muted/40 px-4 py-1.5 text-meta text-muted-foreground">
          Couldn’t refresh. Showing the last copy.
        </div>
      ) : null}

      <PRThreadQueueContext.Provider value={threadQueueValue}>
        <div className="relative flex min-h-0 flex-1 flex-col">
          {findOpen ? (
            <FindBar
              query={find.query}
              current={find.current}
              count={find.count}
              focusToken={findFocus}
              placeholder="Find in pull request"
              onQuery={find.search}
              onStep={find.step}
              onClose={() => setFindOpen(false)}
            />
          ) : null}
          {logCheck && pr ? (
            <div {...paneProps("log", "flex flex-col")}>
              <PRCheckLog path={path} number={pr.number} check={logCheck} act={act} onBack={() => setLogCheck(null)} />
            </div>
          ) : null}
          {pr && !unavailable ? (
            <div key={`conversation:${pr.number}`} {...paneProps("conversation", "overflow-auto px-4 py-3")}>
              <div className="mx-auto w-full max-w-4xl">
                <PRConversation
                  path={path}
                  pr={pr}
                  busy={writes > 0}
                  act={act}
                  onShowFile={(f) => {
                    setFile({ path: f, token: Date.now() });
                    setTab("files");
                  }}
                  onShowLog={setLogCheck}
                  onBrief={(kind) => void brief(kind)}
                />
              </div>
            </div>
          ) : null}
          {pr && !unavailable && filesOpened.current === pr.number ? (
            <div key={`files:${pr.number}`} {...paneProps("files", "flex flex-col overflow-hidden")}>
              <PRFiles
                projectId={projectId}
                path={path}
                pr={pr}
                busy={writes > 0}
                act={act}
                focus={file}
                showAll={findOpen && front === "files"}
              />
            </div>
          ) : null}
          {body ? (
            <div {...paneProps(tab, cn("px-4 py-3", tab === "list" ? "flex flex-col overflow-hidden" : "overflow-auto"))}>
              <div className={cn("mx-auto w-full max-w-4xl", tab === "list" && "flex min-h-0 flex-1 flex-col")}>{body}</div>
            </div>
          ) : null}
        </div>

        {pr && queuedThreads.length > 0 && !logCheck ? (
          <div className="flex shrink-0 items-center justify-between gap-2 border-t border-border/70 bg-muted/30 px-4 py-2 text-xs">
            <span className="text-foreground/90">
              <span className="font-medium tabular-nums">{queuedThreads.length}</span>{" "}
              review {queuedThreads.length === 1 ? "conversation" : "conversations"} queued
            </span>
            <div className="flex items-center gap-1.5">
              <AgentTargetPicker
                candidates={agentTarget.candidates}
                target={agentTarget.target}
                onChange={agentTarget.setTarget}
                projectId={agentTarget.targetProjectId}
                onProjectChange={agentTarget.setTargetProjectId}
                side="top"
                label="Send review threads to"
                disabled={writes > 0}
              />
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={writes > 0}
                onClick={() => setQueuedThreadIds(new Set())}
              >
                Clear
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={writes > 0}
                onClick={() => void sendQueuedThreads()}
              >
                <Bot className="size-3.5" />
                Send to agent
              </Button>
            </div>
          </div>
        ) : null}
      </PRThreadQueueContext.Provider>
    </div>
  );
}
