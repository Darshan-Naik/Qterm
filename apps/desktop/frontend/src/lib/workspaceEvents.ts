/**
 * Lightweight custom-event dispatchers for opening cross-feature dialogs
 * without creating circular or mixed static/dynamic module imports.
 */

export function dispatchNewBot(): void {
  window.dispatchEvent(new CustomEvent("qterm:new-bot"));
}

export function dispatchNewOrchestrator(projectId = ""): void {
  window.dispatchEvent(new CustomEvent("qterm:new-orchestrator", { detail: { projectId } }));
}

export function dispatchNewAutomation(projectId?: string): void {
  window.dispatchEvent(new CustomEvent("qterm:new-automation", { detail: { projectId } }));
}

export function dispatchManageAutomations(projectId?: string): void {
  window.dispatchEvent(new CustomEvent("qterm:manage-automations", { detail: { projectId } }));
}
