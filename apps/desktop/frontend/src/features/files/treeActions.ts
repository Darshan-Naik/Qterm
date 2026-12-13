// Filesystem actions behind the file tree's menus, keys and drags. Each one
// reports its own failure as a toast and returns the path it produced (or
// null), so the tree only has to refresh and move its selection.
import { toast } from "sonner";
import { uiStore } from "@/store/store";
import { confirm } from "@/lib/confirm";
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

export type TreeClipboard = { projectId: string; mode: "copy" | "cut"; paths: string[] };

function errorText(e: unknown, fallback: string): string {
  return String((e as { message?: string })?.message || e || fallback);
}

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

function projectRoot(projectId: string): string {
  return uiStore.get().projects.find((p) => p.id === projectId)?.path?.replace(/\/+$/, "") || "";
}

/** Keep open file tabs and the active editor (and unsaved edits) on a file that moved. */
function followOpenFile(projectId: string, from: string, to: string) {
  const root = projectRoot(projectId);
  if (root) moveUnsaved(`${root}/${from}`, `${root}/${to}`);
  const cur = uiStore.get();
  let tabsChanged = false;
  const nextTabs = cur.openFileTabs.map((t) => {
    if (t.projectId !== projectId || t.repoPath) return t;
    const next = remapPath(t.path, from, to);
    if (next === t.path) return t;
    tabsChanged = true;
    return { ...t, path: next, id: fileTabId({ projectId: t.projectId, repoPath: t.repoPath, path: next }) };
  });
  let nextOverlay = cur.editorOverlay;
  if (nextOverlay?.kind === "file" && nextOverlay.projectId === projectId && !nextOverlay.repoPath) {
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
function closeIfDeleted(projectId: string, path: string) {
  const cur = uiStore.get();
  const nextTabs = cur.openFileTabs.filter(
    (t) => !(t.projectId === projectId && !t.repoPath && isAncestorOf(path, t.path)),
  );
  const tabsChanged = nextTabs.length !== cur.openFileTabs.length;
  let nextOverlay = cur.editorOverlay;
  if (
    nextOverlay?.kind === "file" &&
    nextOverlay.projectId === projectId &&
    !nextOverlay.repoPath &&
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
  projectId: string,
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
  return run(() => fn(projectId, parent, name.trim()), kind === "file" ? "Could not create file" : "Could not create folder");
}

export async function renameEntry(projectId: string, entry: DirEntry, name: string): Promise<string | null> {
  const next = name.trim();
  if (next === entry.name) return entry.path;
  const bad = invalidName(next);
  if (bad) {
    toast.error(bad);
    return null;
  }
  const target = joinPath(parentOf(entry.path), next);
  const out = await run(() => FsRename(projectId, entry.path, target), "Could not rename");
  if (out != null) followOpenFile(projectId, entry.path, out || target);
  return out;
}

/** Move entries into a folder. Returns the new paths of those that moved. */
export async function moveEntries(projectId: string, paths: string[], toDir: string): Promise<string[]> {
  const moved: string[] = [];
  for (const path of paths) {
    if (isAncestorOf(path, toDir)) {
      toast.error("Can't move a folder into itself");
      continue;
    }
    const target = joinPath(toDir, baseName(path));
    if (target === path) continue;
    const out = await run(() => FsRename(projectId, path, target), `Could not move ${baseName(path)}`);
    if (out == null) continue;
    followOpenFile(projectId, path, out || target);
    moved.push(out || target);
  }
  return moved;
}

export async function copyEntries(projectId: string, paths: string[], toDir: string): Promise<string[]> {
  const copied: string[] = [];
  for (const path of paths) {
    const out = await run(() => FsCopy(projectId, path, toDir, ""), `Could not copy ${baseName(path)}`);
    if (out) copied.push(out);
  }
  return copied;
}

export async function duplicateEntry(projectId: string, entry: DirEntry): Promise<string | null> {
  return run(() => FsCopy(projectId, entry.path, parentOf(entry.path), ""), "Could not duplicate");
}

export async function pasteEntries(clip: TreeClipboard, toDir: string): Promise<string[]> {
  return clip.mode === "cut"
    ? moveEntries(clip.projectId, clip.paths, toDir)
    : copyEntries(clip.projectId, clip.paths, toDir);
}

export async function deleteEntry(projectId: string, entry: DirEntry): Promise<boolean> {
  const ok = await confirm({
    title: `Delete ${entry.name}?`,
    description: entry.kind === "dir" ? "The folder and everything in it is removed from disk." : "The file is removed from disk.",
    confirmLabel: "Delete",
    destructive: true,
  });
  if (!ok) return false;
  const out = await run(() => FsDelete(projectId, entry.path), "Could not delete");
  if (out == null) return false;
  closeIfDeleted(projectId, entry.path);
  return true;
}

export function revealEntry(projectId: string, path: string) {
  void FsReveal(projectId, path).catch((e) => toast.error(errorText(e, "Could not reveal")));
}

export function copyPathText(projectId: string, path: string, relative: boolean) {
  const root = projectRoot(projectId);
  const text = relative || !root ? path || "." : path ? `${root}/${path}` : root;
  void navigator.clipboard?.writeText(text).then(
    () => toast.success(relative ? "Relative path copied" : "Path copied"),
    () => toast.error("Could not copy"),
  );
}

/** Copy files dropped from Finder into a project folder. Returns the new paths. */
export async function importExternal(projectId: string, toDir: string, absPaths: string[]): Promise<string[]> {
  const added: string[] = [];
  for (const abs of absPaths) {
    const out = await run(() => FsImportExternal(projectId, toDir, abs), `Could not import ${baseName(abs)}`);
    if (out) added.push(out);
  }
  return added;
}
