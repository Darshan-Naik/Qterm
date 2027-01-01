import type { OrchestratorApprovalMode } from "@/features/orchestrators/orchestratorApproval";
import { DEFAULT_ROSTER, type OrchestratorRoster } from "@/features/orchestrators/orchestratorRoster";
import { DEFAULT_EXPIRY } from "@/features/schedules/options";
import { DEFAULT_TIMING_DRAFT, type ExpiryChoice, type TimingDraft } from "@/features/schedules/timing";

// Plain defaults for the New tab's draft, kept free of React and feature barrels
// so small windows that read the draft don't pull the chat or schedule editors.

export type OrchestratorSetupState = {
  roster: OrchestratorRoster;
  approvalMode: OrchestratorApprovalMode;
};

export const DEFAULT_ORCHESTRATOR_SETUP: OrchestratorSetupState = {
  roster: DEFAULT_ROSTER,
  approvalMode: "autonomous",
};

export type ScheduleSetupState = {
  name: string;
  timing: TimingDraft;
  sessionMode: string;
  notify: string;
  expiry: ExpiryChoice;
};

export const DEFAULT_SCHEDULE_SETUP: ScheduleSetupState = {
  name: "",
  timing: DEFAULT_TIMING_DRAFT,
  sessionMode: "same",
  notify: "on-alert",
  expiry: DEFAULT_EXPIRY,
};

export type BotSetupState = {
  templateId: string;
  name: string;
  purpose: string;
  /** Chosen face, or null for the one the name picks. */
  icon: string | null;
  faceColor?: string;
  showBubble: boolean;
};

export const DEFAULT_BOT_SETUP: BotSetupState = {
  templateId: "blank",
  name: "",
  purpose: "",
  icon: null,
  showBubble: true,
};
