import { isWorkingAnim } from "@/lib/sessionAnim";
import { uiStore, type AnimateState } from "@/store/ui";
import { ReportAgentActivity } from "../../wailsjs/go/main/App";

export type AgentActivityBuckets = { input: string[]; done: string[]; running: string[] };

/** Sessions that need input, are done or are working, from the hook states behind the orbs. */
export function agentActivityBuckets(anims: Record<string, AnimateState>): AgentActivityBuckets {
  const out: AgentActivityBuckets = { input: [], done: [], running: [] };
  for (const [id, state] of Object.entries(anims)) {
    if (state === "action_required") out.input.push(id);
    else if (state === "task_complete") out.done.push(id);
    else if (isWorkingAnim(state)) out.running.push(id);
  }
  return out;
}

const REPORT_DELAY_MS = 250;

/**
 * Tell main which agents are working (keep awake, extensions' activity).
 * Coalesced: hook bursts settle into one call.
 */
export function startAgentActivityReport(): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let last = "";
  const flush = () => {
    timer = null;
    const buckets = agentActivityBuckets(uiStore.get().paneAnimations);
    const key = JSON.stringify(buckets);
    if (key === last) return;
    last = key;
    void ReportAgentActivity(buckets.input, buckets.done, buckets.running).catch(() => {
      last = "";
    });
  };
  const unsub = uiStore.subscribe((s, prev) => {
    if (s.paneAnimations === prev.paneAnimations || timer) return;
    timer = setTimeout(flush, REPORT_DELAY_MS);
  });
  flush();
  return () => {
    unsub();
    if (timer) clearTimeout(timer);
  };
}
