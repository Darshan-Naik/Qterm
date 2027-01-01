import { useCallback } from "react";
import { invalidateQuery, useQuery } from "qortex-query-react";
import { useSettingsChanged } from "@/hooks/useSettingsChanged";
import { WorktreeReview } from "../../../wailsjs/go/main/App";
import type { ReviewedWorktree } from "./worktreeReview";

const KEY = ["worktree-review"] as const;

export const refreshWorktreeReview = () => invalidateQuery(KEY);

/** Every project's worktrees and what is known of each. Git is asked a lot for it, so only as the page opens or something here changes. */
export function useWorktreeReview() {
  // The rules decide what counts as unused, and a clean-up says so here too.
  useSettingsChanged(useCallback(() => void refreshWorktreeReview(), []));
  return useQuery(KEY, {
    fetcher: async (): Promise<ReviewedWorktree[]> => (await WorktreeReview()) ?? [],
    persist: false,
    refetchOnSubscribe: "always",
  });
}
