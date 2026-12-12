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
