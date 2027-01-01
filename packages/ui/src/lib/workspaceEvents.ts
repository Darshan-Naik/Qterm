/**
 * Lightweight custom-event dispatchers for opening cross-feature dialogs
 * without creating circular or mixed static/dynamic module imports.
 */

export function dispatchNewBot(): void {
  window.dispatchEvent(new CustomEvent("qterm:new-bot"));
}

export function dispatchEditBot(botId: string): void {
  window.dispatchEvent(new CustomEvent("qterm:edit-bot", { detail: { botId } }));
}

export function dispatchNewOrchestrator(projectId = ""): void {
  window.dispatchEvent(new CustomEvent("qterm:new-orchestrator", { detail: { projectId } }));
}

export function dispatchNewSchedule(projectId?: string): void {
  window.dispatchEvent(new CustomEvent("qterm:new-schedule", { detail: { projectId } }));
}

export function dispatchManageSchedules(projectId?: string): void {
  window.dispatchEvent(new CustomEvent("qterm:manage-schedules", { detail: { projectId } }));
}
