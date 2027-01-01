export type ProviderRunStatus =
  "idle" | "queued" | "running" | "succeeded" | "unchanged" | "failed";

export type ProviderUpdateStatus =
  | "up-to-date"
  | "update-available"
  | "required-update"
  | "not-installed"
  | "unknown";

export type ProviderUpdate = {
  adapterId: string;
  displayName: string;
  enabled: boolean;
  installed: boolean;
  binaryPath?: string;
  realPath?: string;
  installMethod: string;
  currentVersion?: string;
  latestVersion?: string;
  minVersion?: string;
  status: ProviderUpdateStatus;
  canAutoUpdate: boolean;
  updateCommand?: string;
  installCommand?: string;
  releaseChannel?: string;
  /** The update replaces the install with the chosen channel's own package. */
  channelSwitch?: { installedLatest?: string };
  checkedAt?: number;
  checking: boolean;
  run: {
    status: ProviderRunStatus;
    startedAt?: number;
    finishedAt?: number;
    message?: string;
    output?: string;
    /** It finishes an app update, and is told in a toast. */
    afterAppUpdate?: boolean;
  };
};

export type ProviderUpdateSettings = {
  checkProviders: boolean;
  autoUpdateProviders: boolean;
};

export type ProviderUpdateState = {
  settings: ProviderUpdateSettings;
  providers: ProviderUpdate[];
};
