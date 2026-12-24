import { useEffect } from "react";
import { invalidateQuery, setQueryData, useQuery } from "qortex-query-react";
import {
  GetPullRequestDetail,
  GetPullRequestDiff,
  ListPullRequests,
  LookupPullRequest,
  SessionPullRequest,
  SessionPullRequests,
} from "../../../wailsjs/go/main/App";
import { parseDiff } from "@/features/diff/parseDiff";
import type { PullRequestDetail, PullRequestList, PullRequestLookup, SessionPullRequests as TSessionPullRequests } from "./types";
import { useQueryWhen } from "@/queries/useQueryWhen";

// Every PR read goes through here: a panel opens on its last answer and the
// fresh one replaces it behind. Go caches per PR too, and drops that on writes.

const detailKey = (path: string, number: number) => ["pr-detail", path, number] as const;
const lookupKey = (path: string) => ["pr-lookup", path] as const;
const listKey = (path: string, query: string, state: string) => ["pr-list", path, query, state] as const;
export const sessionPRKey = (sessionId: string) => ["pr-session", sessionId] as const;

async function fetchDetail(path: string, number: number, force: boolean): Promise<PullRequestDetail> {
  const res = await GetPullRequestDetail(path, number, force);
  if (!res?.ok || !res.pr) throw new Error(res?.error || "Could not load the pull request.");
  return res.pr as unknown as PullRequestDetail;
}

export function usePullRequestDetail(path: string, number: number | null, enabled: boolean) {
  return useQueryWhen(detailKey(path, number ?? 0), {
    fetcher: () => fetchDetail(path, number ?? 0, false),
    enabled: enabled && !!path && !!number,
    staleTime: 15_000,
    refetchOnSubscribe: "always",
    usePreviousDataOnError: true,
    persist: true,
  });
}

/**
 * What a pull request changes, by file. One patch for all of them, kept for as
 * long as its head commit is the one on GitHub.
 */
export function usePullRequestDiff(path: string, number: number, head: string) {
  const query = useQuery(["pr-diff", path, number, head], {
    fetcher: async () => {
      const res = await GetPullRequestDiff(path, number, "", head);
      if (!res?.ok) throw new Error(res?.error || "Could not load the diff.");
      return new Map(parseDiff(res.diff || "").map((file) => [file.path, file]));
    },
    staleTime: Infinity,
    persist: false,
  });
  return { files: query.data ?? null, error: query.error };
}

export function usePullRequestLookup(path: string, enabled: boolean) {
  return useQueryWhen(lookupKey(path), {
    fetcher: async () => (await LookupPullRequest(path, false)) as unknown as PullRequestLookup,
    enabled: enabled && !!path,
    staleTime: 15_000,
    refetchOnSubscribe: "always",
    usePreviousDataOnError: true,
    persist: true,
  });
}

export function usePullRequestList(path: string, query: string, state: "open" | "closed", enabled: boolean) {
  return useQueryWhen(listKey(path, query, state), {
    fetcher: async () => (await ListPullRequests(path, query, state, false)) as unknown as PullRequestList,
    enabled: enabled && !!path,
    staleTime: 15_000,
    refetchOnSubscribe: "always",
    usePreviousDataOnError: true,
    persist: true,
  });
}

/** A session's branch PR, for the sidebar row. */
export function useSessionPullRequest(sessionId: string, enabled: boolean) {
  return useQueryWhen(sessionPRKey(sessionId), {
    fetcher: async () => (await SessionPullRequest(sessionId)) as unknown as PullRequestLookup,
    enabled: enabled && !!sessionId,
    staleTime: 60_000,
    usePreviousDataOnError: true,
  });
}

export const sessionPRsKey = (sessionId: string) => ["pr-session-all", sessionId] as const;

/** The branch's PR and the session's other PRs, for the session inspector. */
export function useSessionPullRequests(sessionId: string, enabled: boolean) {
  return useQueryWhen(sessionPRsKey(sessionId), {
    fetcher: async () => (await SessionPullRequests(sessionId)) as unknown as TSessionPullRequests,
    enabled: enabled && !!sessionId,
    staleTime: 30_000,
    refetchOnSubscribe: "always",
    usePreviousDataOnError: true,
    persist: true,
  });
}

/** Bypasses both caches (the Refresh button). */
export async function refreshPullRequest(path: string, number: number | null) {
  const tasks: Promise<unknown>[] = [
    LookupPullRequest(path, true).then((l) => setQueryData(lookupKey(path), l)),
  ];
  if (number) {
    tasks.push(fetchDetail(path, number, true).then((d) => setQueryData(detailKey(path, number), d)));
  }
  await Promise.allSettled(tasks);
}

/**
 * After a push or a branch switch: another pull request may be the branch's
 * now, or the same one has new commits. Read past both caches.
 */
export async function branchChanged(path: string) {
  if (!path) return;
  await refreshPullRequest(path, null);
  notifyPullRequestsChanged();
}

/** After a write: Go has already dropped its copy, so these re-read GitHub. */
export function invalidatePullRequest(path: string, number: number | null) {
  if (number) invalidateQuery(detailKey(path, number));
  invalidateQuery(lookupKey(path));
}

/** Keeps an open panel current: a slow poll plus a re-read on window focus. */
export function usePullRequestPolling(path: string, number: number | null, active: boolean) {
  useEffect(() => {
    if (!active || !path) return;
    const tick = () => {
      if (document.visibilityState === "visible") invalidatePullRequest(path, number);
    };
    const timer = window.setInterval(tick, 60_000);
    window.addEventListener("focus", tick);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", tick);
    };
  }, [path, number, active]);
}

const CHANGED_EVENT = "qterm:pull-requests-changed";

/** Tells PR marks elsewhere (sidebar rows) that a PR just changed. */
export function notifyPullRequestsChanged() {
  window.dispatchEvent(new Event(CHANGED_EVENT));
}

export function onPullRequestsChanged(handler: () => void): () => void {
  window.addEventListener(CHANGED_EVENT, handler);
  return () => window.removeEventListener(CHANGED_EVENT, handler);
}
