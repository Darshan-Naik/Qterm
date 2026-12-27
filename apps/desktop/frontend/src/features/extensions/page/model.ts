import type { CatalogEntry, ExtensionInfo, ExtensionManifest } from "../types";

/**
 * One extension as the Extensions page shows it: installed, in the catalog,
 * or both. Its manifest is the installed one's when there is one.
 */
export type ExtensionItem = {
  id: string;
  name: string;
  manifest: ExtensionManifest | null;
  installed: ExtensionInfo | null;
  entry: CatalogEntry | null;
  /** The catalog has a newer copy than the one installed. */
  update: boolean;
  /** Screenshot URLs, ready for an <img>. */
  screenshots: string[];
};

/** One line each, as the install dialog lists them. */
export const CAPABILITY_LABELS: Record<string, string> = {
  "workspace:read": "See your projects and sessions",
  "sessions:control": "Start sessions, send prompts and interrupt agents",
  "connectors:read": "See which MCP servers and connectors are connected",
  "chat:read": "Read conversations",
  "bots:read": "See your bots and their jobs",
  "bots:control": "Change a bot's mood",
  "pullRequests:read": "See your projects' pull requests",
  "git:read": "See your projects' branches and changes",
  "files:read": "Read files in your projects",
  "files:write": "Change files in your projects",
  "terminals:read": "See your terminals and what they print",
  "terminals:control": "Open terminals and type into them",
  "usage:read": "See how much of your agent plans is used",
  "system:control": "Keep this Mac awake",
  notifications: "Show notifications",
  clipboard: "Read and write the clipboard",
  "shell:open": "Open links in your browser",
  "system:read": "See CPU and memory use on this Mac",
  network: "Reach the internet from its panels",
  "agent:tools": "Give agents new tools",
};

export const BACKGROUND_LINE = "Run its own code in the background, with full access to this Mac";

export function capabilityLabel(cap: string): string {
  return CAPABILITY_LABELS[cap] ?? cap;
}

export const SOURCE_LABEL: Record<string, string> = {
  zip: "From an archive",
  user: "Installed",
  folder: "Copied from a folder",
  link: "Linked folder",
  url: "Downloaded",
  catalog: "From the catalog",
  builtin: "From the catalog",
};

/** Only what came from the catalog is the catalog's to update. */
export function fromCatalog(ext: ExtensionInfo): boolean {
  return ext.source?.kind === "catalog" || ext.source?.kind === "builtin";
}

/** A bundled install has no sha to compare, so its version stands in. */
export function catalogHasUpdate(entry: CatalogEntry, ext: ExtensionInfo): boolean {
  if (ext.source?.kind === "catalog") return (ext.source.sha || "") !== entry.sha;
  if (ext.source?.kind === "builtin") return ext.version !== entry.manifest.version;
  return false;
}

function withToken(url: string, token: string, extra?: Record<string, string>): string {
  const params = new URLSearchParams(extra);
  if (token) params.set("token", token);
  const q = params.toString();
  return q ? `${url}${url.includes("?") ? "&" : "?"}${q}` : url;
}

function installedShots(ext: ExtensionInfo, base: { url: string; token: string }): string[] {
  if (!base.url || !ext.enabled || ext.paused) return [];
  return (ext.screenshots ?? []).map((p) =>
    withToken(`${base.url}/ext/${encodeURIComponent(ext.id)}/${p.replace(/^\/+/, "")}`, base.token, {
      v: String(ext.rev || 0),
    }),
  );
}

function catalogShots(entry: CatalogEntry, base: { url: string; token: string }): string[] {
  if (!base.url) return [];
  return entry.screenshots.map((p) => withToken(`${base.url}${p}`, base.token));
}

function manifestOf(ext: ExtensionInfo): ExtensionManifest {
  return {
    id: ext.id,
    name: ext.name,
    version: ext.version,
    description: ext.description,
    author: ext.author,
    homepage: ext.homepage,
    screenshots: ext.screenshots,
    capabilities: ext.capabilities ?? [],
    contributes: ext.contributes ?? {},
    main: ext.hasMain ? "main" : undefined,
  };
}

export function buildItems(
  installed: ExtensionInfo[],
  catalog: CatalogEntry[],
  base: { url: string; token: string },
): ExtensionItem[] {
  const entries = new Map(catalog.map((e) => [e.manifest.id, e]));
  const items: ExtensionItem[] = installed.map((ext) => {
    const entry = entries.get(ext.id) ?? null;
    const own = installedShots(ext, base);
    return {
      id: ext.id,
      name: ext.name || ext.id,
      manifest: manifestOf(ext),
      installed: ext,
      entry,
      update: entry ? catalogHasUpdate(entry, ext) : false,
      screenshots: entry && entry.screenshots.length > 0 ? catalogShots(entry, base) : own,
    };
  });
  const have = new Set(installed.map((e) => e.id));
  for (const entry of catalog) {
    if (have.has(entry.manifest.id)) continue;
    items.push({
      id: entry.manifest.id,
      name: entry.manifest.name,
      manifest: entry.manifest,
      installed: null,
      entry,
      update: false,
      screenshots: catalogShots(entry, base),
    });
  }
  return items.sort((a, b) => a.name.localeCompare(b.name));
}

export function matchesQuery(item: ExtensionItem, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return [item.name, item.id, item.manifest?.description, item.manifest?.author]
    .filter(Boolean)
    .some((text) => String(text).toLowerCase().includes(needle));
}

/** What it adds, as a short list: "2 themes · 1 panel · tools for agents". */
export function summarize(manifest: ExtensionManifest | null): string {
  const c = manifest?.contributes;
  if (!c) return "";
  const count = (n: number | undefined, one: string, many = `${one}s`) =>
    n ? `${n} ${n === 1 ? one : many}` : null;
  return [
    count(c.themes?.length, "theme"),
    count(c.iconThemes?.length, "file icon set"),
    count(c.styles?.length, "stylesheet"),
    c.fonts ? "fonts" : null,
    count(c.commands?.length, "command"),
    count(c.titleBar?.length, "title-bar button"),
    count(c.bottomBar?.length, "bottom-bar item"),
    count(c.dialogs?.length, "dialog"),
    count(c.settings?.length, "setting"),
    count(c.sidebar?.length, "sidebar view"),
    count(c.panels?.length, "panel"),
    count(c.windows?.length, "window"),
    c.chat ? "chat additions" : null,
    count(c.bots?.faces?.length, "bot face"),
    c.bots?.poses || c.bots?.moods ? "bot animation" : null,
    c.orbs ? "activity orbs" : null,
    c.editor?.lineNotes ? "line notes" : null,
    count(c.tools?.length, "tool for agents", "tools for agents"),
  ]
    .filter(Boolean)
    .join(" · ");
}

/** The kind of thing it is, for the card: its biggest contribution. */
export function kindOf(manifest: ExtensionManifest | null): string | null {
  const c = manifest?.contributes;
  if (!c) return null;
  if (c.themes?.length) return "Theme";
  if (c.iconThemes?.length) return "File icons";
  if (c.tools?.length) return "Agent tools";
  if (c.sidebar?.length || c.panels?.length || c.windows?.length) return "Panels";
  if (c.titleBar?.length || c.bottomBar?.length) return "Toolbar";
  if (c.chat) return "Chat";
  if (c.editor?.lineNotes) return "Editor";
  if (c.bots || c.orbs) return "Bots";
  if (c.fonts) return "Fonts";
  if (c.styles?.length) return "Styles";
  if (c.commands?.length) return "Commands";
  return null;
}

/** Installed extensions only: one installed some other way opens nothing elsewhere. */
export function extensionLink(id: string): string {
  return `qterm://extension/${encodeURIComponent(id)}`;
}

/** Whether it runs: its own switch, unless all of them are held off. */
export function switchLabel(ext: ExtensionInfo): "On" | "Paused" | "Off" {
  if (!ext.enabled) return "Off";
  return ext.paused ? "Paused" : "On";
}

export function needsApproval(ext: ExtensionInfo): boolean {
  return (ext.pending?.length ?? 0) > 0 || ext.background === "needs-approval";
}
