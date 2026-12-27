// A VS Code icon theme, as the app draws file and folder icons from it. Pure,
// so it can be tested without a window.

type IconRules = {
  file: string;
  folder: string;
  folderExpanded: string;
  fileNames: Record<string, string>;
  fileExtensions: Record<string, string>;
  folderNames: Record<string, string>;
  folderNamesExpanded: Record<string, string>;
};

type IconManifest = IconRules & {
  /** Rules that win under a light, or a high contrast, theme. */
  light: IconRules;
  highContrast: IconRules;
};

export type IconPack = {
  manifest: IconManifest;
  /** Where an icon the manifest names is drawn from, or null. */
  urlFor: (iconId: string) => string | null;
};

export type IconScheme = "light" | "dark" | "highContrast";

function stringMap(value: unknown): Record<string, string> {
  const out: Record<string, string> = Object.create(null) as Record<string, string>;
  if (!value || typeof value !== "object" || Array.isArray(value)) return out;
  for (const [key, v] of Object.entries(value)) if (typeof v === "string" && v) out[key.toLowerCase()] = v;
  return out;
}

function rulesOf(value: unknown): IconRules {
  const raw = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const name = (key: string) => (typeof raw[key] === "string" ? (raw[key] as string) : "");
  return {
    file: name("file"),
    folder: name("folder"),
    folderExpanded: name("folderExpanded"),
    fileNames: stringMap(raw.fileNames),
    fileExtensions: stringMap(raw.fileExtensions),
    folderNames: stringMap(raw.folderNames),
    folderNamesExpanded: stringMap(raw.folderNamesExpanded),
  };
}

/** `rel`, written in `file`, as a path in the extension's folder; null when it climbs out of it. */
export function besideFile(file: string, rel: string): string | null {
  if (!rel.trim() || rel.startsWith("/")) return null;
  const parts = file.split("/").slice(0, -1);
  for (const part of rel.trim().replace(/\\/g, "/").split("/")) {
    if (!part || part === ".") continue;
    if (part !== "..") parts.push(part);
    else if (parts.pop() === undefined) return null;
  }
  return parts.join("/") || null;
}

/**
 * `svgs` holds icons by name when the set ships as one file; otherwise each
 * is a file of its own, at the address `urlOf` gives its path.
 */
export function buildIconPack(
  raw: unknown,
  manifestPath: string,
  svgs: Record<string, unknown> | null,
  urlOf: (file: string) => string,
): IconPack {
  const source = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const defs = (source.iconDefinitions ?? {}) as Record<string, { iconPath?: unknown } | undefined>;
  const find = (iconId: string): string | null => {
    const svg = svgs?.[iconId];
    if (typeof svg === "string") return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    const path = defs[iconId]?.iconPath;
    const file = typeof path === "string" ? besideFile(manifestPath, path) : null;
    return file ? urlOf(file) || null : null;
  };
  // Kept per icon: a tree asks for the same few hundreds of times.
  const urls = new Map<string, string | null>();
  return {
    manifest: { ...rulesOf(source), light: rulesOf(source.light), highContrast: rulesOf(source.highContrast) },
    urlFor: (iconId) => {
      if (!iconId) return null;
      let url = urls.get(iconId);
      if (url === undefined) urls.set(iconId, (url = find(iconId)));
      return url;
    },
  };
}

/** The last name in a path and, for rules like ".github/workflows", the one before it with it. */
function namesOf(path: string): string[] {
  const parts = path.toLowerCase().split(/[\\/]+/).filter(Boolean);
  const base = parts[parts.length - 1] ?? "";
  return parts.length > 1 ? [`${parts[parts.length - 2]}/${base}`, base] : [base];
}

function rulesFor(pack: IconPack, scheme: IconScheme): IconRules[] {
  return scheme === "dark" ? [pack.manifest] : [pack.manifest[scheme], pack.manifest];
}

/** The first of these icons the pack can draw. */
function firstUrl(pack: IconPack, rules: IconRules[], candidates: ((r: IconRules) => string | undefined)[]) {
  for (const pick of candidates) {
    for (const r of rules) {
      const url = pack.urlFor(pick(r) ?? "");
      if (url) return url;
    }
  }
  return null;
}

export function fileIconUrl(pack: IconPack, path: string, scheme: IconScheme): string | null {
  const names = namesOf(path);
  const base = names[names.length - 1];
  // From the first dot on, so "test.tsx" wins over "tsx", and ".env" is "env".
  const suffixes: string[] = [];
  for (let dot = base.indexOf("."); dot !== -1 && dot < base.length - 1; dot = base.indexOf(".", dot + 1)) {
    suffixes.push(base.slice(dot + 1));
  }
  return firstUrl(pack, rulesFor(pack, scheme), [
    ...names.map((name) => (r: IconRules) => r.fileNames[name]),
    ...suffixes.map((ext) => (r: IconRules) => r.fileExtensions[ext]),
    (r) => r.file,
  ]);
}

export function folderIconUrl(pack: IconPack, path: string, open: boolean, scheme: IconScheme): string | null {
  return firstUrl(pack, rulesFor(pack, scheme), [
    ...namesOf(path).map((name) => (r: IconRules) => (open ? r.folderNamesExpanded : r.folderNames)[name]),
    (r) => (open ? r.folderExpanded : r.folder),
  ]);
}
