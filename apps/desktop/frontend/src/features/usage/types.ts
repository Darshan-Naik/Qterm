/** What a window measures: a plan window by its length, or spend beyond the plan. */
export type UsageWindowKind = "session" | "daily" | "weekly" | "monthly" | "extra";

export type UsageWindow = {
  label: string;
  usedPercent: number;
  resetsAt?: string;
  detail?: string;
  /** Absent when the provider doesn't say (per-model pools, balances). */
  kind?: UsageWindowKind;
  /** Limits one model or feature only. */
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
  limits: UsageLimits | null;
  firstAt: number | null;
  lastAt: number | null;
  /** When this provider's limits or scan last succeeded (unix ms). */
  fetchedAt?: number;
};

/** Live usage state pushed from Go as providers finish syncing. */
export type UsageSnapshot = {
  reports: AgentUsageReport[];
  /** Unix ms of the last reading; 0 before the first. */
  updatedAt: number;
  syncing: boolean;
  syncingAdapterIds: string[];
};

export type UsageRefreshOptions = {
  adapterId?: string;
  /** Read live limits without rescanning transcripts. */
  limitsOnly?: boolean;
  /** Skip throttles and cached probes (a manual refresh). */
  fresh?: boolean;
};
