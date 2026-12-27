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
