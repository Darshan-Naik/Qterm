import { Call } from "@wailsio/runtime";
import { toast } from "sonner";
import { ChatSend, CreateBot, SendFirstPrompt } from "../../../wailsjs/go/main/App";
import { applyChatChoices, hasChatChoices, type ChatChoices } from "@/features/chat";
import type { ComposerAttachment } from "@/features/chat/composer/attachments";
import { expiresAtFor, openAutomationsManager, scheduleFromDraft } from "@/features/automations";
import { resolveBotFace } from "@/features/bots/resolveBotFace";
import { refreshOrchestrators } from "@/features/orchestrators";
import { errorMessage } from "@/lib/errorMessage";
import { openWorkspaceTab } from "@/lib/openWorkspaceTab";
import { revealSessionInSidebar } from "@/lib/revealSession";
import { createAgentChat } from "@/lib/sessions";
import { automationTabId, orchestratorTabId } from "@/lib/workspaceTabs";
import { invalidateAutomations, invalidateBots } from "@/queries";
import type { AutomationSetupState } from "./AutomationSetup";
import type { BotSetupState } from "./BotSetup";
import { titleFromText } from "./newChatMemory";
import { closeNewChat, NEW_CHAT_TAB_ID, replaceNewChatTab } from "./newChatTab";
import type { OrchestratorSetupState } from "./OrchestratorSetup";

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
}): Promise<boolean> {
  const info = await createAgentChat(opts.projectId, {
    adapterId: opts.adapterId,
    view: opts.inChat ? "chat" : "cli",
    cwd: opts.worktree,
    replaceTabId: NEW_CHAT_TAB_ID,
  });
  const failed = (e: unknown) => toast.error(errorMessage(e, "Couldn't send the message"));
  if (opts.inChat) {
    await applyChatChoices(info.id, opts.choices, opts.startedWith);
    const prompt =
      opts.text || (opts.attachments.length === 1 ? "See the attachment." : "See the attachments.");
    const images = opts.attachments.map(({ mediaType, data }) => ({ mediaType, data }));
    void ChatSend(info.id, prompt, images).catch(failed);
  } else {
    void SendFirstPrompt(info.id, opts.text).catch(failed);
  }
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
    openWorkspaceTab(orchestratorTabId(orchestrator.id), opts.projectId, { replaceTabId: NEW_CHAT_TAB_ID });
  } else {
    await closeNewChat();
  }
  if (orchestrator?.leadSessionId) void revealSessionInSidebar(orchestrator.leadSessionId);
  return true;
}

/** An automation; it has no session until its first run. Its tab takes the New tab's place. */
export async function createAutomation(opts: {
  projectId: string;
  adapterId: string;
  prompt: string;
  setup: AutomationSetupState;
  choices: ChatChoices;
}): Promise<boolean> {
  const name = opts.setup.name.trim() || titleFromText(opts.prompt) || "Automation";
  const automation = (await Call.ByName("main.App.CreateAutomation", {
    projectId: opts.projectId,
    name,
    prompt: opts.prompt,
    schedule: scheduleFromDraft(opts.setup.schedule),
    sessionMode: opts.setup.sessionMode,
    notify: opts.setup.notify,
    adapterId: opts.adapterId || undefined,
    expiresAt: expiresAtFor(opts.setup.expiry),
    ...(hasChatChoices(opts.choices) ? { chat: opts.choices } : {}),
  })) as { id?: string } | null;
  invalidateAutomations();
  if (automation?.id) {
    toast.success(`Scheduled "${name}"`);
    openWorkspaceTab(automationTabId(automation.id), opts.projectId, { replaceTabId: NEW_CHAT_TAB_ID });
    return true;
  }
  toast.success(`Scheduled "${name}"`, {
    action: { label: "View", onClick: () => openAutomationsManager(opts.projectId) },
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
