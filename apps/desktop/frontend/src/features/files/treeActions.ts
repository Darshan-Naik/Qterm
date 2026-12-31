// Filesystem actions behind the file tree's menus, keys and drags. Each one
// reports its own failure as a toast and returns the path it produced (or
// null), so the tree only has to refresh and move its selection.
import { toast } from "sonner";
import { uiStore } from "@/store/store";
import { confirm } from "@/lib/confirm";
import { checkoutFolder } from "@/lib/checkout";
import { errorMessage as errorText } from "@/lib/errorMessage";
import {
  FsCopy,
  FsCreateDir,
  FsCreateFile,
  FsDelete,
  FsImportExternal,
  FsRename,
  FsReveal,
  SaveLayout,
} from "../../../wailsjs/go/main/App";
import type { DirEntry, MutateResult } from "./types";
import { detachTab } from "@/lib/panes";
import { panelTabId, parseFileTab, replaceTabId, type FileTab } from "@/lib/panelTabs";
import { isUnsaved } from "@/lib/unsavedWork";
import { collectSessionIds, findLeafBySession, removeSessionFromTree } from "@/store/splits";
import { resolveFileTabAbsPath } from "./open";
import { documents } from "./documents";
import { moveView } from "./editorViewState";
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

/** Every open file tab, with where its file is on disk. */
function openFiles(): { id: string; tab: FileTab; abs: string }[] {
  return collectSessionIds(uiStore.get().splitTree).flatMap((id) => {
    const tab = parseFileTab(id);
    return tab ? [{ id, tab, abs: resolveFileTabAbsPath(tab) }] : [];
  });
}

/** Keep open file tabs (and unsaved edits) on a file, or the files of a folder, that moved. */
function followOpenFile(checkout: string, from: string, to: string) {
  const root = rootOf(checkout);
  if (!root) return;
  documents.move(`${root}/${from}`, `${root}/${to}`);
  moveView(`${root}/${from}`, `${root}/${to}`);
  const cur = uiStore.get();
  let tree = cur.splitTree;
  if (!tree) return;
  const tabStates = { ...cur.tabStates };
  let focused = cur.focusedSessionId;
  for (const { id, tab, abs } of openFiles()) {
    const next = remapPath(abs, `${root}/${from}`, `${root}/${to}`);
    if (next === abs || !next.startsWith(`${root}/`)) continue;
    const moved = { ...tab, path: tab.path.startsWith("/") ? next : next.slice(abs.length - tab.path.length) };
    const nextId = panelTabId(moved);
    // It took the place of a file that was open too.
    if (findLeafBySession(tree, nextId)) tree = removeSessionFromTree(tree, nextId) ?? tree;
    tree = replaceTabId(tree, id, nextId);
    if (tabStates[id]) tabStates[nextId] = tabStates[id];
    delete tabStates[id];
    if (focused === id) focused = nextId;
  }
  if (tree === cur.splitTree) return;
  uiStore.set({ splitTree: tree, tabStates, focusedSessionId: focused });
  void SaveLayout(cur.activeScope, tree as never);
}

/** Close the tabs of files that were deleted, but for those with text that is now only here. */
function closeIfDeleted(checkout: string, path: string) {
  const gone = `${rootOf(checkout)}/${path}`;
  const ids = openFiles().filter(({ abs }) => isAncestorOf(gone, abs) && !isUnsaved(abs));
  for (const { abs } of ids) documents.drop(abs);
  void detachTab(...ids.map(({ id }) => id));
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
