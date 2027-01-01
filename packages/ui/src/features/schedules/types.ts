export type ScheduleTiming =
  | { kind: "interval"; everyMinutes: number; expr?: string; at?: number }
  | { kind: "cron"; expr: string; everyMinutes?: number; at?: number }
  | { kind: "once"; at: number; everyMinutes?: number; expr?: string };

export type ScheduleRun = {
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
export type ScheduleChat = { model?: string; effort?: string; permissionMode?: string };

/** What its next run will really run with (internal/schedules/execution.go). */
export type ScheduleExecution = {
  adapterId: string;
  agentName: string;
  /** Runs answer in a chat, where the permission modes apply. */
  chat: boolean;
  /** The mode in force; none in a terminal. */
  permissionMode?: string;
  model?: string;
  modelLabel?: string;
  effort?: string;
};

export type Schedule = {
  id: string;
  projectId: string;
  name: string;
  prompt: string;
  timing: ScheduleTiming;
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
  runs: ScheduleRun[];
  runCount?: number;
  chat?: ScheduleChat | null;
  archivedAt?: number;
  runsWith?: ScheduleExecution | null;
};

export type ScheduleInput = {
  projectId: string;
  name: string;
  prompt: string;
  timing: ScheduleTiming;
  adapterId?: string;
  sessionMode: string;
  sessionId?: string;
  notify: string;
  expiresAt: number | null;
  enabled?: boolean;
  chat?: ScheduleChat;
};
