import { Call } from "@/engine/runtime";
import { toast } from "sonner";
import { ChatSend, ChatSetBoosts, CreateBot, SendFirstPrompt } from "../../../wailsjs/go/main/App";
import type { ChatBoosts } from "@/features/agent-choices";
import { applyChatChoices, hasChatChoices, type ChatChoices } from "@/features/chat";
import type { ComposerAttachment } from "@/features/chat/composer/attachments";
import { expiresAtFor, openSchedulesManager, timingFromDraft } from "@/features/schedules";
import { resolveBotFace } from "@/features/bots/resolveBotFace";
import { refreshOrchestrators } from "@/features/orchestrators";
import { errorMessage } from "@/lib/errorMessage";
import { openWorkspaceTab } from "@/lib/openWorkspaceTab";
import { revealSessionInSidebar } from "@/lib/revealSession";
import { createAgentChat, HOME_PROJECT_ID } from "@/lib/sessions";
import { scheduleTabId, orchestratorTabId } from "@/lib/workspaceTabs";
import { invalidateSchedules, invalidateBots } from "@/queries";
import { handOver } from "./handOver";
import { titleFromText } from "./newChatMemory";
import { closeNewChat, NEW_CHAT_TAB_ID, replaceNewChatTab } from "./newChatTab";
import type { BotSetupState, OrchestratorSetupState, ScheduleSetupState } from "./setupDefaults";

/** Model and effort only: what an orchestrator or bot takes (each runs its own mode). */
function modelAndEffort(choices: ChatChoices): ChatChoices {
  return {
    ...(choices.model ? { model: choices.model } : {}),
    ...(choices.effort ? { effort: choices.effort } : {}),
  };
}

/** A session; it opens where the New tab was and gets the message. */
export async function startSession(opts: {
  projectId: string;
  /** "" for the project's own folder. */
  worktree: string;
  adapterId: string;
  /** False for an agent with only a terminal interface. */
  inChat: boolean;
  text: string;
  attachments: ComposerAttachment[];
  choices: ChatChoices;
  /** What the agent's chats start with by themselves. */
  startedWith: ChatChoices;
  boosts?: ChatBoosts;
  /** One of the agent's accounts; unset for the one in use. */
  accountId?: string;
}): Promise<boolean> {
  let shown: Promise<void> | undefined;
  const info = await createAgentChat(opts.projectId, {
    adapterId: opts.adapterId,
    view: opts.inChat ? "chat" : "cli",
    cwd: opts.worktree,
    accountId: opts.accountId,
    replaceTabId: NEW_CHAT_TAB_ID,
    within: (show, sessionId) => (shown = handOver(show, sessionId)),
  });
  const failed = (e: unknown) => toast.error(errorMessage(e, "Couldn't send the message"));
  if (opts.inChat) {
    await applyChatChoices(info.id, opts.choices, opts.startedWith);
    if (opts.boosts) await ChatSetBoosts(info.id, opts.boosts).catch(() => undefined);
    const prompt =
      opts.text || (opts.attachments.length === 1 ? "See the attachment." : "See the attachments.");
    const images = opts.attachments.map(({ mediaType, data }) => ({ mediaType, data }));
    void ChatSend(info.id, prompt, images).catch(failed);
  } else {
    void SendFirstPrompt(info.id, opts.text).catch(failed);
  }
  // The message doesn't wait for it, but the New tab keeps its text until it has gone.
  await shown;
  void revealSessionInSidebar(info.id);
  return true;
}

/**
 * An orchestrator: the lead starts from the brief and hires from the picked roles.
 * The orchestrator's tab takes the New tab's place.
 */
export async function startOrchestrator(opts: {
  projectId: string;
  worktree: string;
  adapterId: string;
  brief: string;
  /** Empty for any role. */
  roleIds: string[];
  setup: OrchestratorSetupState;
  choices: ChatChoices;
}): Promise<boolean> {
  // By name, so fields a newer backend reads (model, effort) pass through.
  const orchestrator = (await Call.ByName("main.App.CreateOrchestrator", {
    title: titleFromText(opts.brief) || "Untitled orchestrator",
    brief: opts.brief,
    projectId: opts.projectId,
    cwd: opts.worktree,
    adapterId: opts.adapterId,
    approvalMode: opts.setup.approvalMode,
    roleIds: opts.roleIds,
    rememberRoles: opts.setup.roster.remember,
    lead: { role: "lead", name: "", adapterId: opts.adapterId },
    members: [],
    ...modelAndEffort(opts.choices),
  })) as { id?: string; leadSessionId?: string } | null;
  void refreshOrchestrators();
  if (orchestrator?.id) {
    const tabId = orchestratorTabId(orchestrator.id);
    await handOver(() => openWorkspaceTab(tabId, opts.projectId, { replaceTabId: NEW_CHAT_TAB_ID }));
  } else {
    await closeNewChat();
  }
  if (orchestrator?.leadSessionId) void revealSessionInSidebar(orchestrator.leadSessionId);
  return true;
}

/** A schedule; it has no session until its first run. Its tab takes the New tab's place. */
export async function createSchedule(opts: {
  projectId: string;
  adapterId: string;
  prompt: string;
  setup: ScheduleSetupState;
  choices: ChatChoices;
}): Promise<boolean> {
  const name = opts.setup.name.trim() || titleFromText(opts.prompt) || "Schedule";
  const projectId = opts.projectId || HOME_PROJECT_ID;
  const schedule = (await Call.ByName("main.App.CreateSchedule", {
    projectId,
    name,
    prompt: opts.prompt,
    timing: timingFromDraft(opts.setup.timing),
    sessionMode: opts.setup.sessionMode,
    notify: opts.setup.notify,
    adapterId: opts.adapterId || undefined,
    expiresAt: expiresAtFor(opts.setup.expiry),
    ...(hasChatChoices(opts.choices) ? { chat: opts.choices } : {}),
  })) as { id?: string } | null;
  invalidateSchedules();
  if (schedule?.id) {
    toast.success(`Scheduled "${name}"`);
    const tabId = scheduleTabId(schedule.id);
    await handOver(() => openWorkspaceTab(tabId, projectId, { replaceTabId: NEW_CHAT_TAB_ID }));
    return true;
  }
  toast.success(`Scheduled "${name}"`, {
    action: { label: "View", onClick: () => openSchedulesManager(opts.projectId) },
  });
  await closeNewChat();
  return true;
}

/** A bot; its own chat takes the New tab's place. */
export async function createBot(opts: {
  adapterId: string;
  soul: string;
  setup: BotSetupState;
  choices: ChatChoices;
}): Promise<boolean> {
  const face = await resolveBotFace(opts.setup.icon, opts.setup.name, opts.setup.faceColor);
  const bot = await CreateBot({
    icon: face.icon,
    color: face.color,
    name: opts.setup.name.trim(),
    purpose: opts.setup.purpose.trim(),
    soul: opts.soul.trim(),
    adapterId: opts.adapterId,
    showBubble: opts.setup.showBubble,
  });
  invalidateBots();
  if (!bot?.sessionId) {
    await closeNewChat();
    return true;
  }
  await applyChatChoices(bot.sessionId, modelAndEffort(opts.choices));
  toast.success(`${bot.name || "Your bot"} is ready`);
  await replaceNewChatTab(bot.sessionId);
  return true;
}
