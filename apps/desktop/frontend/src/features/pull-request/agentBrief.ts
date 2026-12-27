import { toast } from "sonner";
import type { AgentTarget } from "@/components/agent/AgentTargetPicker";
import { createAgentChat, focusSession, isUnbound } from "@/lib/sessions";
import { workingSessionId } from "@/lib/workingSession";
import { uiStore } from "@/store/ui";
import { DeliverPRBrief, PullRequestBrief } from "../../../wailsjs/go/main/App";

export type BriefKind = "checks" | "review";

export type BriefTarget = {
  sessionId?: AgentTarget;
  projectId?: string;
  cwd?: string;
};

/** The session a brief goes to: an existing one, focused, or a new agent chat. */
export async function resolveBriefTarget(
  target?: BriefTarget
): Promise<{ id: string; name: string } | null> {
  let sessionId = target?.sessionId;
  let sessionName = "";

  if (sessionId === "new") {
    const pid = target?.projectId && !isUnbound(target.projectId) ? target.projectId : "";
    const created = await createAgentChat(pid, { view: "chat", cwd: target?.cwd });
    sessionId = created.id;
    sessionName = created.name;
  } else {
    const chosenId = sessionId || workingSessionId(uiStore.get()) || "";
    if (!chosenId) {
      toast.error("Focus an agent session first.");
      return null;
    }
    sessionId = chosenId;
    const existing = uiStore.get().sessions.find((s) => s.id === chosenId);
    sessionName = existing?.name || "the agent";
    if (existing) {
      await focusSession(existing.id, { mode: "pinned" });
    }
  }

  return { id: sessionId, name: sessionName };
}

/** Delivers a PR brief to its target session. */
export async function deliverBriefToTarget(
  text: string,
  target?: BriefTarget
): Promise<{ id: string; name: string } | null> {
  const destination = await resolveBriefTarget(target);
  if (destination) await DeliverPRBrief(destination.id, text);
  return destination;
}

/**
 * Builds a short brief in main (failing checks with log tails, or unresolved
 * threads with file:line) and hands it to the chosen agent session (or a new one).
 */
export async function sendBriefToAgent(
  path: string,
  number: number,
  kind: BriefKind,
  target?: BriefTarget
): Promise<boolean> {
  try {
    const brief = await PullRequestBrief(path, number, kind);
    if (!brief?.ok) {
      toast.error(brief?.error || "Could not build the brief.");
      return false;
    }
    const destination = await deliverBriefToTarget(brief.text, target);
    if (!destination) return false;
    const what =
      kind === "checks"
        ? `${brief.count} failing check${brief.count === 1 ? "" : "s"}`
        : `${brief.count} comment${brief.count === 1 ? "" : "s"}`;
    toast.success(`Sent ${what} to ${destination.name}`);
    return true;
  } catch (err) {
    toast.error(err instanceof Error ? err.message : String(err));
    return false;
  }
}
