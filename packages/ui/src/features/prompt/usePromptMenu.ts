import { useMemo } from "react";
import { checkoutFolder, splitCheckoutId } from "@/lib/checkout";
import { useUI } from "@/store/ui";
import { promptMenuIcon } from "./promptMenuIcon";
import { fileIndex } from "./promptMatch";
import { TokenChip } from "./TokenChip";
import { useProjectFiles } from "./useProjectFiles";
import { usePromptItems } from "./usePromptItems";
import { usePromptMenuParts, type PromptBox, type PromptMenu } from "./usePromptMenuParts";
import { usePromptPullRequests } from "./usePromptPullRequests";
import { usePromptTags } from "./usePromptTags";
import { usePromptTyping } from "./usePromptTyping";

type PromptMenuOptions = PromptBox & {
  /** Whose files "@" offers: a project, or one of its worktrees (lib/checkout). None: no files. */
  checkout?: string;
  /** Where the agent will run. Default: the checkout's folder. */
  folder?: string;
  /** Empty: the default agent. */
  adapterId?: string;
  /** The session the box belongs to, which it doesn't offer to tag. */
  sessionId?: string;
};

/** The menu every prompt box shares, so anything can be tagged wherever the user writes to an agent. */
export function usePromptMenu({ checkout, folder, adapterId = "", sessionId, ...box }: PromptMenuOptions): PromptMenu {
  const enabled = box.enabled ?? true;
  const typing = usePromptTyping(box.value, enabled);
  const sign = typing.trigger?.sign;
  const mentioning = sign === "@";
  const checkoutPath = useUI((s) => (checkout ? checkoutFolder(checkout, s.projects) : ""));
  const cwd = folder ?? checkoutPath;
  const listed = usePromptItems(adapterId, cwd, enabled, sign === "/" || mentioning);
  const files = useProjectFiles(checkout, mentioning);
  const searchFiles = useMemo(() => fileIndex(files), [files]);
  const all = usePromptTags(mentioning, mentioning);
  const tags = useMemo(
    () => (sessionId ? { ...all, sessions: all.sessions.filter((s) => s.id !== sessionId) } : all),
    [all, sessionId]
  );
  const { prs: pullRequests, note: pullRequestsNote } = usePromptPullRequests(
    cwd,
    checkout ? splitCheckoutId(checkout).projectId : "",
    sign === "#" ? typing.trigger?.query : undefined
  );
  return usePromptMenuParts({
    ...box,
    typing,
    listed,
    searchFiles,
    tags,
    pullRequests,
    pullRequestsNote,
    Chip: TokenChip,
    iconOf: promptMenuIcon,
  });
}
