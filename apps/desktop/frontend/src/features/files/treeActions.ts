// Filesystem actions behind the file tree's menus, keys and drags. Each one
// reports its own failure as a toast and returns the path it produced (or
// null), so the tree only has to refresh and move its selection.
import { toast } from "sonner";
import { uiStore } from "@/store/store";
import { confirm } from "@/lib/confirm";
import { checkoutFolder, checkoutId } from "@/lib/checkout";
import { errorMessage as errorText } from "@/lib/errorMessage";
import {
  FsCopy,
  FsCreateDir,
  FsCreateFile,
  FsDelete,
  FsImportExternal,
  FsRename,
  FsReveal,
} from "../../../wailsjs/go/main/App";
import type { DirEntry, MutateResult } from "./types";
import { fileTabId } from "./open";
import { moveUnsaved } from "./unsaved";
import { baseName, invalidName, isAncestorOf, joinPath, parentOf, remapPath } from "./treeModel";

export type TreeClipboard = { checkout: string; mode: "copy" | "cut"; paths: string[] };

async function run(call: () => Promise<MutateResult>, failure: string): Promise<string | null> {
  try {
    const res = await call();
    if (res?.ok) return res.path || "";
    toast.error(failure, { description: res?.error || undefined });
  } catch (e) {
    toast.error(failure, { description: errorText(e, "") || undefined });
  }
  return null;
}

const rootOf = (checkout: string) => checkoutFolder(checkout, uiStore.get().projects);

/** Whether an open file is one of this checkout's. */
const isIn = (file: { projectId: string | null; repoPath?: string }, checkout: string) =>
  !!file.projectId && checkoutId(file.projectId, file.repoPath) === checkout;

/** Keep open file tabs and the active editor (and unsaved edits) on a file that moved. */
function followOpenFile(checkout: string, from: string, to: string) {
  const root = rootOf(checkout);
  if (root) moveUnsaved(`${root}/${from}`, `${root}/${to}`);
  const cur = uiStore.get();
  let tabsChanged = false;
  const nextTabs = cur.openFileTabs.map((t) => {
    if (!isIn(t, checkout)) return t;
    const next = remapPath(t.path, from, to);
    if (next === t.path) return t;
    tabsChanged = true;
    return { ...t, path: next, id: fileTabId({ projectId: t.projectId, repoPath: t.repoPath, path: next }) };
  });
  let nextOverlay = cur.editorOverlay;
  if (nextOverlay?.kind === "file" && isIn(nextOverlay, checkout)) {
    const next = remapPath(nextOverlay.path, from, to);
    if (next !== nextOverlay.path) nextOverlay = { ...nextOverlay, path: next };
  }
  if (tabsChanged || nextOverlay !== cur.editorOverlay) {
    uiStore.set({
      ...(tabsChanged ? { openFileTabs: nextTabs } : {}),
      ...(nextOverlay !== cur.editorOverlay ? { editorOverlay: nextOverlay } : {}),
    });
  }
}

/** Close open file tabs and editor when the file they show was deleted. */
function closeIfDeleted(checkout: string, path: string) {
  const cur = uiStore.get();
  const nextTabs = cur.openFileTabs.filter(
    (t) => !(isIn(t, checkout) && isAncestorOf(path, t.path)),
  );
  const tabsChanged = nextTabs.length !== cur.openFileTabs.length;
  let nextOverlay = cur.editorOverlay;
  if (
    nextOverlay?.kind === "file" &&
    isIn(nextOverlay, checkout) &&
    isAncestorOf(path, nextOverlay.path)
  ) {
    nextOverlay = null;
  }
  if (tabsChanged || nextOverlay !== cur.editorOverlay) {
    uiStore.set({
      ...(tabsChanged ? { openFileTabs: nextTabs } : {}),
      ...(nextOverlay !== cur.editorOverlay ? { editorOverlay: nextOverlay } : {}),
    });
  }
}

export async function createEntry(
  checkout: string,
  kind: "file" | "dir",
  parent: string,
  name: string,
): Promise<string | null> {
  const bad = invalidName(name);
  if (bad) {
    toast.error(bad);
    return null;
  }
  const fn = kind === "file" ? FsCreateFile : FsCreateDir;
  return run(() => fn(checkout, parent, name.trim()), kind === "file" ? "Could not create file" : "Could not create folder");
}

export async function renameEntry(checkout: string, entry: DirEntry, name: string): Promise<string | null> {
  const next = name.trim();
  if (next === entry.name) return entry.path;
  const bad = invalidName(next);
  if (bad) {
    toast.error(bad);
    return null;
  }
  const target = joinPath(parentOf(entry.path), next);
  const out = await run(() => FsRename(checkout, entry.path, target), "Could not rename");
  if (out != null) followOpenFile(checkout, entry.path, out || target);
  return out;
}

/** Move entries into a folder. Returns the new paths of those that moved. */
export async function moveEntries(checkout: string, paths: string[], toDir: string): Promise<string[]> {
  const moved: string[] = [];
  for (const path of paths) {
    if (isAncestorOf(path, toDir)) {
      toast.error("Can't move a folder into itself");
      continue;
    }
    const target = joinPath(toDir, baseName(path));
    if (target === path) continue;
    const out = await run(() => FsRename(checkout, path, target), `Could not move ${baseName(path)}`);
    if (out == null) continue;
    followOpenFile(checkout, path, out || target);
    moved.push(out || target);
  }
  return moved;
}

export async function copyEntries(checkout: string, paths: string[], toDir: string): Promise<string[]> {
  const copied: string[] = [];
  for (const path of paths) {
    const out = await run(() => FsCopy(checkout, path, toDir, ""), `Could not copy ${baseName(path)}`);
    if (out) copied.push(out);
  }
  return copied;
}

export async function duplicateEntry(checkout: string, entry: DirEntry): Promise<string | null> {
  return run(() => FsCopy(checkout, entry.path, parentOf(entry.path), ""), "Could not duplicate");
}

export async function pasteEntries(clip: TreeClipboard, toDir: string): Promise<string[]> {
  return clip.mode === "cut"
    ? moveEntries(clip.checkout, clip.paths, toDir)
    : copyEntries(clip.checkout, clip.paths, toDir);
}

export async function deleteEntry(checkout: string, entry: DirEntry): Promise<boolean> {
  const ok = await confirm({
    title: `Move ${entry.name} to the Trash?`,
    confirmLabel: "Move to Trash",
    destructive: true,
  });
  if (!ok) return false;
  const out = await run(() => FsDelete(checkout, entry.path), "Could not delete");
  if (out == null) return false;
  closeIfDeleted(checkout, entry.path);
  return true;
}

export function revealEntry(checkout: string, path: string) {
  void FsReveal(checkout, path).catch((e) => toast.error(errorText(e, "Could not reveal")));
}

export function copyPathText(checkout: string, path: string, relative: boolean) {
  const root = rootOf(checkout);
  const text = relative || !root ? path || "." : path ? `${root}/${path}` : root;
  void navigator.clipboard?.writeText(text).then(
    () => toast.success(relative ? "Relative path copied" : "Path copied"),
    () => toast.error("Could not copy"),
  );
}

/** Copy files dropped from Finder into a project folder. Returns the new paths. */
export async function importExternal(checkout: string, toDir: string, absPaths: string[]): Promise<string[]> {
  const added: string[] = [];
  for (const abs of absPaths) {
    const out = await run(() => FsImportExternal(checkout, toDir, abs), `Could not import ${baseName(abs)}`);
    if (out) added.push(out);
  }
  return added;
}
