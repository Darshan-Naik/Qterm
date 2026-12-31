import { useEffect, useState } from "react";
import { Call } from "@wailsio/runtime";
import { toast } from "sonner";
import { EventsOn } from "../../../wailsjs/runtime/runtime";

export type ExternalBrowserProfile = {
  browserId: string;
  browserName: string;
  dir: string;
  name: string;
  email?: string;
  hasCookies: boolean;
  hasHistory: boolean;
  hasPasswords?: boolean;
  extensionCount: number;
};

export type ExternalBrowserProfiles = {
  profiles: ExternalBrowserProfile[];
  blocked: boolean;
};

export type CookieImportResult = {
  ok: boolean;
  imported?: number;
  skipped?: number;
  undecryptable?: number;
  googleSkipped?: number;
  error?: string;
};

export type HistoryImportResult = {
  ok: boolean;
  imported?: number;
  error?: string;
};

export type BrowserExtensionSource = "store" | "browser" | "unpacked";

export type BrowserExtension = {
  key: string;
  id?: string;
  name: string;
  version: string;
  description?: string;
  icon?: string;
  source: BrowserExtensionSource;
  sourceLabel: string;
  path: string;
  enabled: boolean;
  loaded: boolean;
  error?: string;
  optionsUrl?: string;
  popupUrl?: string;
  unsupported?: string[];
};

export type ExternalExtension = {
  id: string;
  name: string;
  version: string;
  description?: string;
  icon?: string;
  installed: boolean;
  unsupported?: string[];
};

export type ExtensionInstallResult = {
  ok: boolean;
  extension?: BrowserExtension;
  error?: string;
};

export async function listExternalBrowserProfiles(): Promise<ExternalBrowserProfiles> {
  const res = (await Call.ByName("main.App.BrowserExternalProfiles")) as ExternalBrowserProfiles | null;
  return {
    profiles: res?.profiles ?? [],
    blocked: Boolean(res?.blocked),
  };
}

export async function importExternalCookies(
  browserId: string,
  profileDir: string
): Promise<CookieImportResult> {
  const res = (await Call.ByName(
    "main.App.BrowserImportCookies",
    browserId,
    profileDir
  )) as CookieImportResult | null;
  return res ?? { ok: false, error: "Import failed." };
}

export async function importExternalHistory(
  browserId: string,
  profileDir: string
): Promise<HistoryImportResult> {
  const res = (await Call.ByName(
    "main.App.BrowserImportHistory",
    browserId,
    profileDir
  )) as HistoryImportResult | null;
  return res ?? { ok: false, error: "Import failed." };
}

export async function openFullDiskAccessSettings(): Promise<void> {
  await Call.ByName("main.App.BrowserOpenFullDiskAccessSettings");
}

export async function browserExtensionsSupported(): Promise<boolean> {
  try {
    return Boolean(await Call.ByName("main.App.BrowserExtensionsSupported"));
  } catch {
    return false;
  }
}

export async function listBrowserExtensions(): Promise<BrowserExtension[]> {
  const res = (await Call.ByName("main.App.BrowserListExtensions")) as BrowserExtension[] | null;
  return res ?? [];
}

export async function listExternalExtensions(
  browserId: string,
  profileDir: string
): Promise<ExternalExtension[]> {
  const res = (await Call.ByName(
    "main.App.BrowserListExternalExtensions",
    browserId,
    profileDir
  )) as ExternalExtension[] | null;
  return res ?? [];
}

export async function installExtensionFromStore(input: string): Promise<ExtensionInstallResult> {
  const res = (await Call.ByName(
    "main.App.BrowserInstallExtensionFromStore",
    input
  )) as ExtensionInstallResult | null;
  return res ?? { ok: false, error: "Install failed." };
}

export async function pickUnpackedExtensionFolder(): Promise<string> {
  const res = (await Call.ByName("main.App.BrowserPickUnpackedExtensionFolder")) as string | null;
  return res ?? "";
}

export async function addUnpackedExtension(dir: string): Promise<ExtensionInstallResult> {
  const res = (await Call.ByName(
    "main.App.BrowserAddUnpackedExtension",
    dir
  )) as ExtensionInstallResult | null;
  return res ?? { ok: false, error: "Couldn't load that extension." };
}

export async function importExternalExtension(
  browserId: string,
  profileDir: string,
  extId: string
): Promise<ExtensionInstallResult> {
  const res = (await Call.ByName(
    "main.App.BrowserImportExternalExtension",
    browserId,
    profileDir,
    extId
  )) as ExtensionInstallResult | null;
  return res ?? { ok: false, error: "Import failed." };
}

export async function setBrowserExtensionEnabled(
  key: string,
  enabled: boolean
): Promise<BrowserExtension | null> {
  return (await Call.ByName(
    "main.App.BrowserSetExtensionEnabled",
    key,
    enabled
  )) as BrowserExtension | null;
}

export async function reloadBrowserExtension(key: string): Promise<BrowserExtension | null> {
  return (await Call.ByName("main.App.BrowserReloadExtension", key)) as BrowserExtension | null;
}

export async function removeBrowserExtension(key: string): Promise<void> {
  await Call.ByName("main.App.BrowserRemoveExtension", key);
}

export async function openBrowserExtensionPage(key: string, kind: "popup" | "options"): Promise<void> {
  await Call.ByName("main.App.BrowserOpenExtensionPage", key, kind);
}

export function unsupportedExtensionNote(features?: string[]): string | null {
  if (!features || features.length === 0) return null;
  const list = features.length === 1 ? features[0] : `${features.slice(0, -1).join(", ")} and ${features.at(-1)}`;
  return `Needs ${list}, which this browser doesn't have, so it may not work here.`;
}

export function reportExtensionInstall(result: ExtensionInstallResult): boolean {
  if (!result.ok || !result.extension) {
    toast.error(result.error || "Couldn't install extension");
    return false;
  }
  const ext = result.extension;
  if (ext.error) {
    toast.error(`${ext.name} added, but didn't start`, { description: ext.error });
    return true;
  }
  const note = unsupportedExtensionNote(ext.unsupported);
  if (note) {
    toast.success(`Added ${ext.name}`, { description: note });
  } else {
    toast.success(`Added ${ext.name}`);
  }
  return true;
}

// Shared reactive extension list across browser menu, dialog, and settings.
let cachedExtensions: BrowserExtension[] = [];
const extListeners = new Set<() => void>();
let extSubRefCount = 0;
let offExtEvent: (() => void) | null = null;

function notifyExtListeners() {
  for (const fn of extListeners) fn();
}

export async function refreshBrowserExtensions(): Promise<BrowserExtension[]> {
  try {
    cachedExtensions = await listBrowserExtensions();
    notifyExtListeners();
  } catch {
    // Keep last known snapshot on transient error.
  }
  return cachedExtensions;
}

export function useBrowserExtensions(): BrowserExtension[] {
  const [list, setList] = useState<BrowserExtension[]>(cachedExtensions);

  useEffect(() => {
    const sync = () => setList(cachedExtensions);
    extListeners.add(sync);
    if (extSubRefCount === 0) {
      offExtEvent = EventsOn("browser:extensions", () => {
        void refreshBrowserExtensions();
      });
    }
    extSubRefCount += 1;
    void refreshBrowserExtensions();

    return () => {
      extListeners.delete(sync);
      extSubRefCount = Math.max(0, extSubRefCount - 1);
      if (extSubRefCount === 0 && offExtEvent) {
        offExtEvent();
        offExtEvent = null;
      }
    };
  }, []);

  return list;
}
