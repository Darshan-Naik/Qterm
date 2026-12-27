import { useEffect, useMemo, useSyncExternalStore } from "react";
import { readDevice, writeDevice } from "@/lib/deviceStore";
import { subscribeRootAttrs } from "@/lib/rootAttrs";
import { buildIconPack, type IconPack, type IconScheme } from "./iconThemePack";
import { getAssetBase, useActiveExtensions, useAssetBase } from "./store";
import { extensionAssetUrl } from "./themeTokens";
import type { ExtensionIconTheme, ExtensionInfo } from "./types";

// File and folder icons from an extension, picked apart from the theme. The
// pick stays while its extension is off: the app's own icons are drawn, and
// it comes back with the extension.

const PICK_KEY = "qterm.fileIconTheme";

export type IconThemeChoice = ExtensionIconTheme & {
  /** `${extensionId}:${iconThemeId}` */
  key: string;
  extensionId: string;
  extensionName: string;
  rev: number;
};

export function listIconThemes(extensions: ExtensionInfo[]): IconThemeChoice[] {
  return extensions.flatMap((ext) =>
    (ext.contributes?.iconThemes ?? []).map((t) => ({
      ...t,
      key: `${ext.id}:${t.id}`,
      extensionId: ext.id,
      extensionName: ext.name,
      rev: ext.rev,
    })),
  );
}

let picked = readDevice(PICK_KEY) || "";
let packs: Record<string, IconPack> = {};
const loading = new Set<string>();
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

// A pick made in another window.
window.addEventListener("storage", (e) => {
  if (e.key !== PICK_KEY) return;
  picked = e.newValue || "";
  emit();
});

/** Puts an icon theme on by its key; "" goes back to the app's own icons. */
export function applyIconTheme(key: string) {
  if (key === picked) return;
  picked = key;
  writeDevice(PICK_KEY, key || null);
  emit();
}

const getPicked = (): string => picked;
const getPacks = (): Record<string, IconPack> => packs;

export function useIconThemes(): { current: string; choices: IconThemeChoice[] } {
  const extensions = useActiveExtensions();
  const key = useSyncExternalStore(subscribe, getPicked, getPicked);
  return useMemo(() => {
    const choices = listIconThemes(extensions);
    return { current: choices.some((c) => c.key === key) ? key : "", choices };
  }, [extensions, key]);
}

async function readJson(url: string): Promise<unknown> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/** One pack per address: a reload of the extension, or of the app, reads it again. */
const packId = (t: IconThemeChoice, base: string): string => `${base}|${t.key}@${t.rev}`;

async function loadPack(theme: IconThemeChoice) {
  const { url, token } = getAssetBase();
  const id = packId(theme, url);
  if (!url || packs[id] || loading.has(id)) return;
  loading.add(id);
  const urlOf = (file: string) => extensionAssetUrl(url, token, theme.extensionId, file, theme.rev);
  try {
    const [manifest, svgs] = await Promise.all([
      readJson(urlOf(theme.path)),
      theme.icons ? readJson(urlOf(theme.icons)) : null,
    ]);
    // Only one is ever on.
    packs = { [id]: buildIconPack(manifest, theme.path, svgs as Record<string, unknown> | null, urlOf) };
    emit();
  } catch (e) {
    console.warn(`Couldn't load the icon theme ${theme.key}`, e);
  } finally {
    loading.delete(id);
  }
}

/** The icon set that is on, once it is read; null for the app's own icons. */
export function useIconPack(): IconPack | null {
  const extensions = useActiveExtensions();
  const { url } = useAssetBase();
  const key = useSyncExternalStore(subscribe, getPicked, getPicked);
  const all = useSyncExternalStore(subscribe, getPacks, getPacks);
  const theme = useMemo(
    () => (key ? listIconThemes(extensions).find((t) => t.key === key) : undefined),
    [extensions, key],
  );
  useEffect(() => {
    if (theme) void loadPack(theme);
  }, [theme, url]);
  return theme ? all[packId(theme, url)] ?? null : null;
}

function readScheme(): IconScheme {
  const { classList } = document.documentElement;
  if (classList.contains("theme-high-contrast")) return "highContrast";
  return classList.contains("dark") ? "dark" : "light";
}

export function useIconScheme(): IconScheme {
  return useSyncExternalStore(subscribeRootAttrs, readScheme, readScheme);
}
