import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { motion } from "motion/react";
import { AppWindow, Bot, ExternalLink, GitPullRequest, Loader2, RefreshCw } from "lucide-react";
import { MOTION_SPRING_PILL } from "@/lib/motion";
import { toast } from "sonner";
import { AgentTargetPicker, findProjectIdForPath, useAgentTarget } from "@/components/agent/AgentTargetPicker";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import { ChatFindBar } from "@/features/chat/ChatFindBar";
import { useChatFind } from "@/features/chat/useChatFind";
import { registerFindHandler } from "@/lib/findController";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";
import { BrowserOpenURL } from "../../../wailsjs/runtime/runtime";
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

function Centered({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center text-xs text-muted-foreground">
      {children}
    </div>
  );
}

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
  const bodyRef = useRef<HTMLDivElement>(null);
  const find = useChatFind(bodyRef, shown && findOpen);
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

  let body: ReactNode;
  if (unavailable) {
    body = (
      <Centered>
        <GitPullRequest className="size-5 opacity-60" />
        <span className="selectable">{unavailable}</span>
        <Button size="sm" variant="ghost" onClick={() => void refresh()}>
          Try again
        </Button>
      </Centered>
    );
  } else if (tab === "list") {
    body = <PRList path={path} onOpen={openOther} />;
  } else if (tab === "create") {
    body =
      branchPR ? (
        <Centered>
          <span>This branch already has #{branchPR.number}.</span>
          <Button size="sm" variant="outline" onClick={showBranchPR}>
            Open it
          </Button>
        </Centered>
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
        <Centered>
          <span className="selectable">{errorText(detail.error)}</span>
          <Button size="sm" variant="ghost" onClick={() => void refresh()}>
            Try again
          </Button>
        </Centered>
      ) : !number && lookup.data ? (
        <Centered>
          <span>No pull request for this branch.</span>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => setTab("create")}>
              New pull request
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setTab("list")}>
              Browse all
            </Button>
          </div>
        </Centered>
      ) : (
        <Centered>
          <Loader2 className="size-4 animate-spin" />
        </Centered>
      );
  } else if (tab === "files") {
    body = (
      <PRFiles
        key={pr.number}
        path={path}
        pr={pr}
        busy={writes > 0}
        act={act}
        focus={file}
        showAll={findOpen}
      />
    );
  } else {
    body = (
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
    );
  }

  return (
    <div className="flex size-full min-h-0 min-w-0 flex-col bg-background">
      <div className="shrink-0 border-b border-border/70 px-4 pt-2.5">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2">
          {pr ? <PRStateIcon state={pr.state} className="size-4" /> : <GitPullRequest className="size-4 text-muted-foreground" />}
          <h2 className="selectable min-w-32 flex-1 truncate text-[13px] font-medium">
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
            <WithTooltip label="Refresh">
              <Button size="icon" variant="ghost" className="size-7" aria-label="Refresh" onClick={() => void refresh()}>
                <RefreshCw className={cn("size-3.5", loading && "animate-spin")} />
              </Button>
            </WithTooltip>
            {pr?.url ? (
              <WithTooltip label="Open on GitHub">
                <Button size="icon" variant="ghost" className="size-7" aria-label="Open on GitHub" onClick={() => BrowserOpenURL(pr.url)}>
                  <ExternalLink className="size-3.5" />
                </Button>
              </WithTooltip>
            ) : null}
            {onOpenWindow ? (
              <WithTooltip label="Open in window">
                <Button size="icon" variant="ghost" className="size-7" aria-label="Open pull request in window" onClick={onOpenWindow}>
                  <AppWindow className="size-3.5" />
                </Button>
              </WithTooltip>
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
                <span className="rounded-full bg-muted px-1.5 text-[10.5px] tabular-nums text-muted-foreground">{count}</span>
              ) : null}
              {tab === id ? (
                <motion.span
                  layoutId={`pr-tab-${indicatorId}`}
                  transition={MOTION_SPRING_PILL}
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-primary"
                  aria-hidden
                />
              ) : null}
            </button>
          ))}
        </div>
      </div>

      {pr && detail.error && !logCheck ? (
        <div className="shrink-0 border-b border-border/60 bg-muted/40 px-4 py-1.5 text-[11px] text-muted-foreground">
          Couldn’t refresh. Showing the last copy.
        </div>
      ) : null}

      <PRThreadQueueContext.Provider value={threadQueueValue}>
        <div className="relative flex min-h-0 flex-1 flex-col">
          {findOpen ? (
            <ChatFindBar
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
            <div ref={bodyRef} className="flex min-h-0 flex-1 flex-col">
              <PRCheckLog path={path} number={pr.number} check={logCheck} act={act} onBack={() => setLogCheck(null)} />
            </div>
          ) : (
            <div
              ref={bodyRef}
              className={cn(
                "min-h-0 flex-1",
                tab === "files" && pr ? "flex flex-col overflow-hidden" : "px-4 py-3",
                tab === "list" && "flex flex-col overflow-hidden",
                tab !== "list" && !(tab === "files" && pr) && "overflow-auto"
              )}
            >
              {tab === "files" && pr ? (
                body
              ) : (
                <div className={cn("mx-auto w-full max-w-4xl", tab === "list" && "flex min-h-0 flex-1 flex-col")}>{body}</div>
              )}
            </div>
          )}
        </div>

        {pr && queuedThreads.length > 0 && !logCheck ? (
          <div className="flex shrink-0 items-center justify-between gap-2 border-t border-border/70 bg-muted/30 px-4 py-2 text-[12px]">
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
                className="h-7 px-2 text-[11.5px]"
                disabled={writes > 0}
                onClick={() => setQueuedThreadIds(new Set())}
              >
                Clear
              </Button>
              <Button
                type="button"
                size="sm"
                className="h-7 gap-1.5 px-2.5 text-[11.5px]"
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
