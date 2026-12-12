import { toast } from "sonner";
import { uiStore } from "@/store/ui";
import { DeliverPRBrief, PullRequestBrief } from "../../../wailsjs/go/main/App";

export type BriefKind = "checks" | "review";

/**
 * Builds a short brief in main (failing checks with log tails, or unresolved
 * threads with file:line) and hands it to the focused agent session.
 */
export async function sendBriefToAgent(path: string, number: number, kind: BriefKind): Promise<boolean> {
  const sessionId = uiStore.get().focusedSessionId;
  if (!sessionId) {
    toast.error("Focus an agent session first.");
    return false;
  }
  try {
    const brief = await PullRequestBrief(path, number, kind);
    if (!brief?.ok) {
      toast.error(brief?.error || "Could not build the brief.");
      return false;
    }
    await DeliverPRBrief(sessionId, brief.text);
    const name = uiStore.get().sessions.find((s) => s.id === sessionId)?.name || "the agent";
    const what =
      kind === "checks"
        ? `${brief.count} failing check${brief.count === 1 ? "" : "s"}`
        : `${brief.count} comment${brief.count === 1 ? "" : "s"}`;
    toast.success(`Sent ${what} to ${name}`);
    return true;
  } catch (err) {
    toast.error(err instanceof Error ? err.message : String(err));
    return false;
  }
}
