export type GitFilesViewMode = "flat" | "tree";

const STORAGE_KEY = "qterm.gitFilesView";

export function loadGitFilesViewMode(): GitFilesViewMode {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "tree" ? "tree" : "flat";
  } catch {
    return "flat";
  }
}

export function saveGitFilesViewMode(mode: GitFilesViewMode) {
  try {
    window.localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // Per-device convenience only.
  }
}

const FOLDED_KEY = "qterm.gitFoldedSections";

/** Whether a section of the changes list (by its label) is folded on this device. */
export function loadGitSectionFolded(label: string): boolean {
  try {
    const raw = window.localStorage.getItem(FOLDED_KEY);
    const labels = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(labels) && labels.includes(label);
  } catch {
    return false;
  }
}

export function saveGitSectionFolded(label: string, folded: boolean) {
  try {
    const raw = window.localStorage.getItem(FOLDED_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    const labels = Array.isArray(parsed) ? parsed.filter((l): l is string => typeof l === "string") : [];
    const next = labels.filter((l) => l !== label);
    if (folded) next.push(label);
    window.localStorage.setItem(FOLDED_KEY, JSON.stringify(next));
  } catch {
    // Per-device convenience only.
  }
}

/** Which file is in which section, as one string: changes when a file is staged, unstaged, appears or goes. */
export function gitFilesSignature(files: { path: string; staged?: boolean; unstaged?: boolean }[]): string {
  return files.map((f) => `${f.path}:${f.staged ? 1 : 0}${f.unstaged ? 1 : 0}`).join("|");
}
