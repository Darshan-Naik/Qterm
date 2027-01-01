export type UsageWindow = {
  label: string;
  usedPercent: number;
  resetsAt?: string;
  detail?: string;
  /** What it measures; absent when the provider doesn't say. */
  kind?: "session" | "daily" | "weekly" | "monthly" | "extra" | (string & {});
  /** Limits one model or feature, not the whole plan. */
  scoped?: boolean;
};

export type UsageLimits = {
  windows: UsageWindow[];
  source: string;
  note?: string;
};

export type UsageModelStat = {
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreationTokens: number;
  totalTokens: number;
  costUsd: number | null;
};

export type UsageDayStat = {
  date: string;
  totalTokens: number;
};

export type UsageTotals = {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreationTokens: number;
  totalTokens: number;
  costUsd: number | null;
  sessions: number;
};

export type AgentUsageReport = {
  adapterId: string;
  name: string;
  totals: UsageTotals;
  byModel: UsageModelStat[];
  daily: UsageDayStat[];
  /** Whose limits these are, where the agent has several accounts; unset for its own login. */
  accountId?: string;
  limits: UsageLimits | null;
  firstAt: number | null;
  lastAt: number | null;
  /** Unix ms of when this was read. */
  fetchedAt?: number;
};

/** How much is left of one account's plan. */
export type AccountLimits = {
  adapterId: string;
  /** "" for the agent's own login. */
  accountId: string;
  limits: UsageLimits | null;
  fetchedAt?: number;
};
