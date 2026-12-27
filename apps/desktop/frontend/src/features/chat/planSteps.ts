import { appToolName } from "../prompt/invocations.ts";
import type { ChatItem, ChatPlanStep } from "./types.ts";

export type NormalizedPlanStatus = "done" | "in_progress" | "pending" | "failed" | "skipped";

export function normalizePlanStatus(status?: string): NormalizedPlanStatus {
  switch ((status || "").trim().toLowerCase()) {
    case "completed":
    case "done":
      return "done";
    case "in_progress":
    case "in-progress":
    case "running":
    case "active":
      return "in_progress";
    case "failed":
    case "error":
      return "failed";
    case "skipped":
    case "cancelled":
    case "canceled":
      return "skipped";
    default:
      return "pending";
  }
}

function compactName(name?: string): string {
  return (name || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** Whether a tool call is the agent updating its checklist. */
export function isPlanToolName(name?: string): boolean {
  const n = compactName(appToolName(name) ?? name);
  return (
    n === "todowrite" ||
    n === "updatetodos" ||
    n === "writetodos" ||
    n === "updatesteps" ||
    n === "updateplan"
  );
}

function isLegacyPlanTool(item: ChatItem): boolean {
  return item.kind === "tool" && isPlanToolName(item.name);
}

/** Extract normalized checklist steps from a plan item or legacy TodoWrite tool item. */
export function extractPlanSteps(item: ChatItem): ChatPlanStep[] {
  if (item.kind === "plan" && Array.isArray(item.steps)) {
    return item.steps
      .filter((s) => typeof s?.content === "string" && s.content.trim().length > 0)
      .map((s, i) => ({
        id: s.id || `step-${i + 1}`,
        content: s.content.trim(),
        status: normalizePlanStatus(s.status),
      }));
  }
  if (!isLegacyPlanTool(item) || !item.result) return [];
  try {
    const parsed = JSON.parse(item.result) as Record<string, unknown>;
    const rawList =
      (Array.isArray(parsed?.todos) && parsed.todos) ||
      (Array.isArray(parsed?.steps) && parsed.steps) ||
      (Array.isArray(parsed?.plan) && parsed.plan) ||
      (Array.isArray(parsed?.items) && parsed.items) ||
      null;
    if (!rawList) return [];
    const out: ChatPlanStep[] = [];
    for (let i = 0; i < rawList.length; i++) {
      const entry = rawList[i] as Record<string, unknown> | null;
      if (!entry || typeof entry !== "object") continue;
      const content = String(
        entry.title ?? entry.content ?? entry.step ?? entry.text ?? entry.label ?? ""
      ).trim();
      if (!content) continue;
      const id = String(entry.id || `step-${i + 1}`);
      const status = normalizePlanStatus(String(entry.status ?? entry.state ?? ""));
      out.push({ id, content, status });
    }
    return out;
  } catch {
    return [];
  }
}

export function isPlanLikeItem(item: ChatItem): boolean {
  if (item.kind === "plan") return true;
  return extractPlanSteps(item).length > 0;
}

/** Return the latest plan belonging to the current turn (after the last user message). */
export function findDockedPlan(
  items: ChatItem[]
): { item: ChatItem; steps: ChatPlanStep[] } | null {
  let lastUserIdx = -1;
  for (let i = items.length - 1; i >= 0; i--) {
    if (items[i].kind === "user") {
      lastUserIdx = i;
      break;
    }
  }
  for (let i = items.length - 1; i > lastUserIdx; i--) {
    const item = items[i];
    const steps = extractPlanSteps(item);
    if (steps.length > 0) {
      return { item, steps };
    }
  }
  return null;
}

export function summarizePlan(steps: ChatPlanStep[]) {
  let done = 0;
  let settled = 0;
  let activeStep: ChatPlanStep | null = null;
  for (const step of steps) {
    const status = normalizePlanStatus(step.status);
    if (status === "done") {
      done++;
      settled++;
    } else if (status === "skipped" || status === "failed") {
      settled++;
    } else if (status === "in_progress" && !activeStep) {
      activeStep = step;
    }
  }
  return {
    done,
    total: steps.length,
    activeStep,
    allDone: steps.length > 0 && settled === steps.length,
    hasActive: activeStep !== null,
  };
}
