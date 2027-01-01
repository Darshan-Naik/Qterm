import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from "react";
import { AnimatePresence } from "motion/react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ChevronsDownUp, ClipboardPaste, FilePlus, FolderOpen, FolderPlus, RefreshCw } from "lucide-react";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { checkoutFolder, splitCheckoutId } from "@/lib/checkout";
import { isTouch } from "@/lib/narrow";
import { cn } from "@/lib/utils";
import { transitionIn, vtKey } from "@/lib/viewTransition";
import { useUI } from "@/store/ui";
import { toggleLineBlame } from "./fileBlamePref";
import { FileHistoryDialog } from "./FileHistoryButton";
import { findFileUsages } from "./navigation";
import type { DirEntry } from "./types";
import type { TreeAction, TreeDragPhase } from "./treeActionTypes";
import { FileTreeNode } from "./FileTreeNode";
import type { FileTreeGitMarks } from "./gitTreeMarks";
import { TreeInputRow } from "./TreeInputRow";
import { useFileTreeData } from "./useFileTreeData";
import { onFileTree } from "./treeEvents";
import { DROP_DIR_ATTR, DROP_CHECKOUT_ATTR, TREE_MOVE_MIME, isTreeMove, readTreeMove } from "./fileTreeDnd";
import { flattenVisible, folderFor, isAncestorOf, parentOf, rowIndex } from "./treeModel";
import {
  copyPathText,
  createEntry,
  deleteEntry,
  duplicateEntry,
  moveEntries,
  pasteEntries,
  renameEntry,
  revealEntry,
  type TreeClipboard,
} from "./treeActions";

export type FileTreeHandle = {
  /** Start a new file or folder in the selected row's folder. */
  create: (kind: "file" | "dir") => void;
  collapseAll: () => void;
  refresh: () => void;
};

const ROOT_ENTRY: DirEntry = { name: "", path: "", kind: "dir" };
const TREE_ROW_HEIGHT = isTouch() ? 40 : 22;

type TreeDisplayItem =
  | { kind: "node"; entry: DirEntry; depth: number }
  | { kind: "input"; parent: string; entryKind: "file" | "dir"; depth: number };

// Cut or copied entries outlive the tree: switching panels shouldn't drop them.
let sharedClipboard: TreeClipboard | null = null;

export function FileTree({
  checkout,
  selectedPath,
  onOpenFile,
  gitMarks,
  filter = "",
  handleRef,
}: {
  /** Whose files (lib/checkout). */
  checkout: string;
  /** The file open in the editor; the tree reveals and highlights it. */
  selectedPath: string | null;
  onOpenFile: (path: string, opts?: { preview?: boolean }) => void;
  /** Git status letters for changed files and change counts for ancestor folders. */
  gitMarks?: FileTreeGitMarks;
  filter?: string;
  handleRef?: Ref<FileTreeHandle>;
}) {
  const { root, children, expanded, setExpanded, collapseAll, revealPath, refresh } = useFileTreeData(checkout);
  const [activePath, setActivePath] = useState<string | null>(selectedPath);
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [creating, setCreating] = useState<{ parent: string; kind: "file" | "dir" } | null>(null);
  const [clipboard, setClipboardState] = useState<TreeClipboard | null>(sharedClipboard);
  const [dropDir, setDropDir] = useState<string | null>(null);
  const [historyPath, setHistoryPath] = useState<string | null>(null);
  const repoPath = useUI((s) => checkoutFolder(checkout, s.projects));
  const containerRef = useRef<HTMLDivElement>(null);

  const rows = useMemo(
    () => (root ? flattenVisible(root, children, expanded, filter) : []),
    [root, children, expanded, filter],
  );

  const displayItems = useMemo<TreeDisplayItem[]>(() => {
    if (root === null) return [];
    const out: TreeDisplayItem[] = [];
    if (creating?.parent === "") {
      out.push({ kind: "input", parent: "", entryKind: creating.kind, depth: 0 });
    }
    for (const { entry, depth } of rows) {
      out.push({ kind: "node", entry, depth });
      if (creating && creating.parent === entry.path && expanded.has(entry.path)) {
        out.push({ kind: "input", parent: entry.path, entryKind: creating.kind, depth: depth + 1 });
      }
    }
    return out;
  }, [root, rows, creating, expanded]);

  const virtualizer = useVirtualizer({
    count: displayItems.length,
    getScrollElement: () => containerRef.current,
    estimateSize: () => TREE_ROW_HEIGHT,
    overscan: 20,
  });

  const displayItemsRef = useRef(displayItems);
  displayItemsRef.current = displayItems;
  const virtualizerRef = useRef(virtualizer);
  virtualizerRef.current = virtualizer;

  const setClipboard = useCallback((next: TreeClipboard | null) => {
    sharedClipboard = next;
    setClipboardState(next);
  }, []);

  const scrollToPath = useCallback((path: string, tries = 30) => {
    const step = (left: number) => {
      const idx = displayItemsRef.current.findIndex((it) => it.kind === "node" && it.entry.path === path);
      if (idx >= 0) {
        virtualizerRef.current.scrollToIndex(idx, { align: "auto" });
      } else if (left > 0) {
        requestAnimationFrame(() => step(left - 1));
      }
    };
    requestAnimationFrame(() => step(tries));
  }, []);

  const focusTree = useCallback(() => {
    containerRef.current?.focus({ preventScroll: true });
  }, []);

  /** After a mutation: re-read, then select (and show) what it produced. */
  const settle = useCallback(
    async (select?: string | null) => {
      await refresh();
      if (!select) return;
      revealPath(select);
      setActivePath(select);
      scrollToPath(select);
    },
    [refresh, revealPath, scrollToPath],
  );

  // A file opened elsewhere (quick open, a terminal link) is shown in the tree.
  useEffect(() => {
    if (!selectedPath) return;
    setActivePath(selectedPath);
    revealPath(selectedPath);
    scrollToPath(selectedPath);
  }, [selectedPath, revealPath, scrollToPath]);

  useEffect(
    () =>
      onFileTree((ev) => {
        if (ev.checkout === checkout) void settle(ev.reveal);
      }),
    [checkout, settle],
  );

  const startCreate = useCallback(
    (kind: "file" | "dir", parent: string) => {
      setRenamingPath(null);
      if (parent) setExpanded(parent, true);
      setCreating({ parent, kind });
    },
    [setExpanded],
  );

  // Rows hold one stable handler; it reads the clipboard through a ref.
  const clipboardRef = useRef(clipboard);
  clipboardRef.current = clipboard;
  const expandedRef = useRef(expanded);
  expandedRef.current = expanded;
  const childrenRef = useRef(children);
  childrenRef.current = children;

  // A folder opened or shut unfolds: the rows below glide rather
  // than jump. One never listed holds its old picture until its listing is in.
  const foldDir = useCallback(
    (path: string, open: boolean) => {
      const waiting = open && childrenRef.current[path] === undefined;
      void transitionIn(
        containerRef.current,
        () => setExpanded(path, open),
        waiting ? { ready: () => childrenRef.current[path] !== undefined } : undefined
      );
    },
    [setExpanded],
  );

  const foldAll = useCallback(() => void transitionIn(containerRef.current, collapseAll), [collapseAll]);

  const onAction = useCallback(
    (action: TreeAction, entry: DirEntry) => {
      const isDir = entry.kind === "dir";
      switch (action) {
        case "select":
          setActivePath(entry.path);
          return;
        case "open":
          setActivePath(entry.path);
          if (isDir) setExpanded(entry.path, true);
          else onOpenFile(entry.path);
          return;
        case "toggle":
          setActivePath(entry.path);
          foldDir(entry.path, !expandedRef.current.has(entry.path));
          return;
        case "rename":
          setCreating(null);
          setRenamingPath(entry.path);
          return;
        case "duplicate":
          void duplicateEntry(checkout, entry).then((out) => {
            if (out) void settle(out);
          });
          return;
        case "delete":
          void deleteEntry(checkout, entry).then((ok) => {
            focusTree();
            if (!ok) return;
            setActivePath(parentOf(entry.path) || null);
            void settle();
          });
          return;
        case "copy":
        case "cut":
          setClipboard({ checkout, mode: action, paths: [entry.path] });
          return;
        case "paste": {
          const clip = clipboardRef.current;
          if (!clip || clip.checkout !== checkout) return;
          const dir = folderFor(entry);
          void pasteEntries(clip, dir).then((out) => {
            if (clip.mode === "cut") setClipboard(null);
            if (dir) setExpanded(dir, true);
            void settle(out[out.length - 1]);
          });
          return;
        }
        case "copyPath":
        case "copyRelativePath":
          copyPathText(checkout, entry.path, action === "copyRelativePath");
          return;
        case "reveal":
          revealEntry(checkout, entry.path);
          return;
        case "toggleBlame":
          toggleLineBlame();
          return;
        case "findUsages":
          if (entry.kind === "file") void findFileUsages(checkout, entry.path);
          return;
        case "history":
          if (entry.kind === "file" && repoPath) setHistoryPath(entry.path);
          return;
        case "newFile":
        case "newFolder":
          startCreate(action === "newFile" ? "file" : "dir", folderFor(entry));
          return;
      }
    },
    [checkout, repoPath, setExpanded, foldDir, onOpenFile, settle, setClipboard, startCreate, focusTree],
  );

  const onOpenPinned = useCallback(
    (entry: DirEntry) => {
      setActivePath(entry.path);
      if (entry.kind === "dir") setExpanded(entry.path, true);
      else onOpenFile(entry.path, { preview: false });
    },
    [setExpanded, onOpenFile],
  );

  const onRename = useCallback(
    (entry: DirEntry, name: string | null) => {
      setRenamingPath(null);
      focusTree();
      if (name == null) return;
      void renameEntry(checkout, entry, name).then((out) => {
            if (out) void settle(out);
          });
    },
    [checkout, settle, focusTree],
  );

  const commitCreate = useCallback(
    (name: string) => {
      const draft = creating;
      setCreating(null);
      focusTree();
      if (!draft) return;
      void createEntry(checkout, draft.kind, draft.parent, name).then((out) => {
        if (!out) return;
        void settle(out);
        if (draft.kind === "file") onOpenFile(out, { preview: false });
      });
    },
    [creating, checkout, settle, onOpenFile, focusTree],
  );

  // ── Drag to move ──────────────────────────────────────────────────────
  // Finder drops don't come through here: the native drop lands in
  // app/subscribeFileDrop, which reads the folder from DROP_DIR_ATTR.
  const dropInto = useCallback(
    (dir: string, e: DragEvent<HTMLElement>) => {
      setDropDir(null);
      const payload = readTreeMove(e);
      if (!payload || payload.checkout !== checkout) return;
      if (isAncestorOf(payload.path, dir) || parentOf(payload.path) === dir) return;
      void moveEntries(checkout, [payload.path], dir).then((out) => {
        if (dir) setExpanded(dir, true);
        void settle(out[0]);
      });
    },
    [checkout, setExpanded, settle],
  );

  const onDrag = useCallback(
    (phase: TreeDragPhase, entry: DirEntry, e: DragEvent<HTMLElement>) => {
      if (phase === "start") {
        e.dataTransfer.setData(TREE_MOVE_MIME, JSON.stringify({ checkout, path: entry.path }));
        e.dataTransfer.setData("text/plain", entry.path);
        e.dataTransfer.effectAllowed = "copyMove";
        setActivePath(entry.path);
        return;
      }
      if (phase === "leave" || !isTreeMove(e)) return;
      e.preventDefault();
      e.stopPropagation();
      const dir = folderFor(entry);
      if (phase === "over") {
        e.dataTransfer.dropEffect = "move";
        setDropDir((cur) => (cur === dir ? cur : dir));
      } else {
        dropInto(dir, e);
      }
    },
    [checkout, dropInto],
  );

  // ── Keyboard ──────────────────────────────────────────────────────────
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).tagName === "INPUT") return;
    const idx = rowIndex(rows, activePath);
    const entry = idx >= 0 ? rows[idx].entry : null;
    const mod = e.metaKey || e.ctrlKey;
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const move = (to: number) => {
      const row = rows[Math.max(0, Math.min(rows.length - 1, to))];
      if (!row) return;
      setActivePath(row.entry.path);
      scrollToPath(row.entry.path, 0);
    };
    let handled = true;
    if (mod && e.altKey && key === "c") {
      if (entry) onAction(e.shiftKey ? "copyRelativePath" : "copyPath", entry);
    } else if (mod && !e.altKey && !e.shiftKey && (key === "c" || key === "x" || key === "d")) {
      if (entry) onAction(key === "c" ? "copy" : key === "x" ? "cut" : "duplicate", entry);
    } else if (mod && !e.altKey && !e.shiftKey && key === "v") {
      onAction("paste", entry ?? ROOT_ENTRY);
    } else if (mod && key === "Backspace") {
      if (entry) onAction("delete", entry);
    } else if (mod || e.altKey) {
      handled = false;
    } else {
      switch (key) {
        case "ArrowDown":
          move(idx + 1);
          break;
        case "ArrowUp":
          move(idx < 0 ? rows.length - 1 : idx - 1);
          break;
        case "Home":
          move(0);
          break;
        case "End":
          move(rows.length - 1);
          break;
        case "ArrowRight":
          if (entry?.kind !== "dir") break;
          if (!expanded.has(entry.path)) foldDir(entry.path, true);
          else move(idx + 1);
          break;
        case "ArrowLeft":
          if (!entry) break;
          if (entry.kind === "dir" && expanded.has(entry.path)) foldDir(entry.path, false);
          else if (parentOf(entry.path)) move(rowIndex(rows, parentOf(entry.path)));
          break;
        case "Enter":
          if (entry) onAction(entry.kind === "dir" ? "toggle" : "open", entry);
          break;
        case "F2":
          if (entry) onAction("rename", entry);
          break;
        case "Delete":
          if (entry) onAction("delete", entry);
          break;
        case "Escape":
          if (clipboard?.mode === "cut") setClipboard(null);
          else handled = false;
          break;
        default:
          handled = false;
      }
    }
    if (handled) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  useImperativeHandle(
    handleRef,
    () => ({
      create: (kind) => {
        const row = rows[rowIndex(rows, activePath)];
        startCreate(kind, folderFor(row?.entry));
      },
      collapseAll: foldAll,
      refresh: () => void refresh(),
    }),
    [rows, activePath, startCreate, foldAll, refresh],
  );

  const canPaste = !!clipboard && clipboard.checkout === checkout;
  const cutSet = clipboard?.mode === "cut" && clipboard.checkout === checkout ? new Set(clipboard.paths) : null;
  const inputRow = (depth: number) =>
    creating ? (
      <TreeInputRow
        key={`create:${creating.parent}:${creating.kind}`}
        kind={creating.kind}
        depth={depth}
        onCommit={commitCreate}
        onCancel={() => {
          setCreating(null);
          focusTree();
        }}
      />
    ) : null;

  let body: ReactNode = null;
  // root === null is the first open of this checkout: rows arrive in a moment.
  if (root !== null && displayItems.length === 0) {
    body = (
      <p className="px-3 py-2 text-meta text-muted-foreground">
        {filter.trim() ? "No matching files" : "Empty folder"}
      </p>
    );
  } else if (root !== null) {
    body = (
      <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
        {virtualizer.getVirtualItems().map((vItem) => {
          const item = displayItems[vItem.index];
          if (!item) return null;
          return (
            <div
              key={item.kind === "input" ? `create:${item.parent}:${item.entryKind}` : item.entry.path}
              className="absolute left-0 top-0 w-full"
              style={{ transform: `translateY(${vItem.start}px)`, height: TREE_ROW_HEIGHT }}
              {...(item.kind === "node" ? vtKey(`file:${item.entry.path}`) : null)}
            >
              {item.kind === "input" ? (
                inputRow(item.depth)
              ) : (
                <FileTreeNode
                  entry={item.entry}
                  depth={item.depth}
                  expanded={expanded.has(item.entry.path)}
                  active={activePath === item.entry.path}
                  opened={selectedPath === item.entry.path}
                  cut={!!cutSet?.has(item.entry.path)}
                  dropTarget={!!dropDir && dropDir === item.entry.path}
                  renaming={renamingPath === item.entry.path}
                  canPaste={canPaste}
                  gitStatus={item.entry.kind === "dir" ? undefined : gitMarks?.files.get(item.entry.path)}
                  folderMark={item.entry.kind === "dir" ? gitMarks?.folders.get(item.entry.path) : undefined}
                  onAction={onAction}
                  onOpenPinned={onOpenPinned}
                  onDrag={onDrag}
                  onRename={onRename}
                />
              )}
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <>
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div
          ref={containerRef}
          role="tree"
          tabIndex={0}
          aria-label="Files"
          data-file-drop-target=""
          {...{ [DROP_DIR_ATTR]: "", [DROP_CHECKOUT_ATTR]: checkout }}
          className={cn(
            "min-h-0 flex-1 overflow-y-auto py-1 outline-none",
            dropDir === "" && "bg-primary/5 ring-1 ring-inset ring-primary/30",
            "[&.file-drop-target-active]:bg-primary/5 [&.file-drop-target-active]:ring-1 [&.file-drop-target-active]:ring-inset [&.file-drop-target-active]:ring-primary/30",
          )}
          onKeyDown={onKeyDown}
          onDragOver={(e) => {
            if (!isTreeMove(e)) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
            setDropDir((cur) => (cur === "" ? cur : ""));
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropDir(null);
          }}
          onDrop={(e) => {
            if (!isTreeMove(e)) return;
            e.preventDefault();
            dropInto("", e);
          }}
          onDragEnd={() => setDropDir(null)}
        >
          {body}
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent className="min-w-[11rem]" onCloseAutoFocus={(e) => e.preventDefault()}>
        <ContextMenuItem onSelect={() => startCreate("file", "")}>
          <FilePlus className="size-3.5 opacity-70" />
          New file
        </ContextMenuItem>
        <ContextMenuItem onSelect={() => startCreate("dir", "")}>
          <FolderPlus className="size-3.5 opacity-70" />
          New folder
        </ContextMenuItem>
        <ContextMenuItem onSelect={foldAll}>
          <ChevronsDownUp className="size-3.5 opacity-70" />
          Collapse all folders
        </ContextMenuItem>
        <ContextMenuItem disabled={!canPaste} onSelect={() => onAction("paste", ROOT_ENTRY)} shortcut="⌘V">
          <ClipboardPaste className="size-3.5 opacity-70" />
          Paste
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem onSelect={() => revealEntry(checkout, "")}>
          <FolderOpen className="size-3.5 opacity-70" />
          Reveal in Finder
        </ContextMenuItem>
        <ContextMenuItem onSelect={() => void refresh()}>
          <RefreshCw className="size-3.5 opacity-70" />
          Refresh
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
    <AnimatePresence>
      {historyPath && repoPath ? (
        <FileHistoryDialog
          open={true}
          onOpenChange={(next) => {
            if (!next) setHistoryPath(null);
          }}
          projectId={splitCheckoutId(checkout).projectId}
          repoPath={repoPath}
          path={historyPath}
        />
      ) : null}
    </AnimatePresence>
    </>
  );
}
