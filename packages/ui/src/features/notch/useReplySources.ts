import { useEffect, useMemo, useState } from "react";
import { fileIndex } from "@/features/prompt/promptMatch";
import {
  fetchProjectFiles,
  fetchPromptItems,
  fetchPromptTags,
  fetchPullRequests,
  NO_TAGS,
  type HeldFiles,
  type PromptNamesFound,
  type PromptPullRequest,
  type PromptTags,
} from "@/features/prompt/promptSources";
import type { Trigger } from "@/features/prompt/promptMatch";
import type { NotchReplyTo } from "./types";

const NO_NAMES: PromptNamesFound = { commands: [], servers: [] };
const NO_FILES: string[] = [];
const NO_PULL_REQUESTS: PromptPullRequest[] = [];
/** Each search is a call to GitHub, so a number isn't looked up digit by digit. */
const PULL_REQUEST_DEBOUNCE_MS = 200;

// The last answers, so the next alert's menu opens on them while it asks again.
const names = new Map<string, PromptNamesFound>();
const files = new Map<string, HeldFiles>();
const pullRequests = new Map<string, PromptPullRequest[]>();
let tags: PromptTags = NO_TAGS;

/** Asks while `wanted`, and draws again with the answer. */
function useAnswer(wanted: boolean, ask: () => Promise<void>, deps: readonly unknown[], delayMs = 0) {
  const [, redraw] = useState(0);
  useEffect(() => {
    if (!wanted) return;
    let here = true;
    const timer = window.setTimeout(() => {
      ask().then(
        () => here && redraw((n) => n + 1),
        () => undefined
      );
    }, delayMs);
    return () => {
      here = false;
      window.clearTimeout(timer);
    };
  }, [wanted, delayMs, ...deps]);
}

/** What a reply's menu offers. `naming` turns true once there is anything to draw as a chip. */
export function useReplySources(to: NotchReplyTo | null | undefined, naming: boolean, trigger: Trigger | null) {
  const { adapterId = "", folder = "", projectId = "" } = to ?? {};
  const mentioning = trigger?.sign === "@";
  const search = trigger?.sign === "#" ? trigger.query : undefined;
  const key = `${adapterId} ${folder}`;

  useAnswer(
    naming && !!adapterId,
    async () => void names.set(key, await fetchPromptItems(adapterId, folder)),
    [adapterId, folder]
  );
  useAnswer(
    mentioning && !!projectId,
    async () => void files.set(projectId, await fetchProjectFiles(projectId, files.get(projectId))),
    [projectId]
  );
  useAnswer(mentioning, async () => void (tags = await fetchPromptTags()), []);
  useAnswer(
    search !== undefined && !!folder,
    async () => void pullRequests.set(folder, await fetchPullRequests(folder, projectId, search ?? "")),
    [folder, projectId, search],
    PULL_REQUEST_DEBOUNCE_MS
  );

  const paths = files.get(projectId)?.items ?? NO_FILES;
  const searchFiles = useMemo(() => fileIndex(paths), [paths]);
  return {
    listed: names.get(key) ?? NO_NAMES,
    searchFiles,
    tags,
    pullRequests: pullRequests.get(folder) ?? NO_PULL_REQUESTS,
  };
}
