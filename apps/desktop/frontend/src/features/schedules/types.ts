export type AutomationSchedule =
  | { kind: "interval"; everyMinutes: number; expr?: string }
  | { kind: "cron"; expr: string; everyMinutes?: number };

export type AutomationRun = {
  id: string;
  scheduledFor: number;
  startedAt: number;
  endedAt?: number;
  status: string;
  trigger: string;
  sessionId?: string;
  summary?: string;
  error?: string;
};

/** Model, effort and mode a run's chat uses, for that run only. */
export type AutomationChat = { model?: string; effort?: string; permissionMode?: string };

export type Automation = {
  id: string;
  projectId: string;
  name: string;
  prompt: string;
  schedule: AutomationSchedule;
  adapterId?: string;
  sessionMode: string;
  sessionId?: string;
  notify: string;
  enabled: boolean;
  nextRunAt: number;
  lastRunAt?: number;
  expiresAt: number | null;
  createdAt: number;
  createdBy?: string;
  runs: AutomationRun[];
  runCount?: number;
  chat?: AutomationChat | null;
  archivedAt?: number;
};

export type AutomationInput = {
  projectId: string;
  name: string;
  prompt: string;
  schedule: AutomationSchedule;
  adapterId?: string;
  sessionMode: string;
  sessionId?: string;
  notify: string;
  expiresAt: number | null;
  enabled?: boolean;
  chat?: AutomationChat;
};
