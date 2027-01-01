import { readDevice, readDeviceList, writeDevice, writeDeviceJSON } from "@/lib/deviceStore";

export type GitFilesViewMode = "flat" | "tree";

const STORAGE_KEY = "qterm.gitFilesView";

export function loadGitFilesViewMode(): GitFilesViewMode {
  return readDevice(STORAGE_KEY) === "tree" ? "tree" : "flat";
}

export function saveGitFilesViewMode(mode: GitFilesViewMode) {
  writeDevice(STORAGE_KEY, mode);
}

const FOLDED_KEY = "qterm.gitFoldedSections";

/** Whether a section of the changes list (by its label) is folded on this device. */
export function loadGitSectionFolded(label: string): boolean {
  return readDeviceList(FOLDED_KEY).includes(label);
}

export function saveGitSectionFolded(label: string, folded: boolean) {
  const rest = readDeviceList(FOLDED_KEY).filter((l) => l !== label);
  writeDeviceJSON(FOLDED_KEY, folded ? [...rest, label] : rest);
}

/** Which file is in which section, as one string: changes when a file is staged, unstaged, appears or goes. */
export function gitFilesSignature(files: { path: string; staged?: boolean; unstaged?: boolean }[]): string {
  return files.map((f) => `${f.path}:${f.staged ? 1 : 0}${f.unstaged ? 1 : 0}`).join("|");
}
