export type UsageWindow = {
  label: string;
  usedPercent: number;
  resetsAt?: string;
  detail?: string;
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
};
