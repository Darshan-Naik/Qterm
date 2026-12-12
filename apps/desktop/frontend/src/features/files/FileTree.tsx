import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { FsDelete, FsReadDir, FsReveal } from "../../../wailsjs/go/main/App";
import { confirm } from "@/lib/confirm";
import type { DirEntry } from "./types";
import { FileTreeNode } from "./FileTreeNode";

export function FileTree({
  projectId,
  selectedPath,
  onSelectFile,
  reloadToken = 0,
  filter = "",
}: {
  projectId: string;
  selectedPath: string | null;
  onSelectFile: (path: string) => void;
  reloadToken?: number;
  filter?: string;
}) {
  const [root, setRoot] = useState<DirEntry[]>([]);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [children, setChildren] = useState<Record<string, DirEntry[]>>({});
  const [loading, setLoading] = useState(false);
  const expandedRef = useRef(expanded);
  expandedRef.current = expanded;

  // Reset cached folder state when switching projects so folders never leak across repos.
  useEffect(() => {
    setExpanded(new Set());
    setChildren({});
    setRoot([]);
  }, [projectId]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const entries = (await FsReadDir(projectId, "")) as DirEntry[];
      setRoot(entries || []);
      const openPaths = [...expandedRef.current];
      if (openPaths.length > 0) {
        const refreshed = await Promise.all(
          openPaths.map(async (dir) => {
            try {
              const list = (await FsReadDir(projectId, dir)) as DirEntry[];
              return [dir, list || []] as const;
            } catch {
              return [dir, [] as DirEntry[]] as const;
            }
          })
        );
        setChildren((prev) => {
          const next = { ...prev };
          for (const [dir, list] of refreshed) next[dir] = list;
          return next;
        });
      }
    } catch {
      setRoot([]);
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll, reloadToken]);

  const toggle = async (path: string) => {
    const willOpen = !expandedRef.current.has(path);
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
    if (willOpen && !children[path]) {
      try {
        const entries = (await FsReadDir(projectId, path)) as DirEntry[];
        setChildren((prev) => ({ ...prev, [path]: entries || [] }));
      } catch {
        setChildren((prev) => ({ ...prev, [path]: [] }));
      }
    }
  };

  const handleDelete = async (entry: DirEntry) => {
    const ok = await confirm({
      title: `Delete "${entry.name}"?`,
      description: entry.kind === "dir" ? "This removes the folder and its contents." : "This removes the file from disk.",
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!ok) return;
    try {
      const res = await FsDelete(projectId, entry.path);
      if (!res?.ok) {
        toast.error(res?.error || "Could not delete");
        return;
      }
      void loadAll();
    } catch (e) {
      toast.error(String((e as { message?: string })?.message || e || "Could not delete"));
    }
  };

  const handleReveal = async (entry: DirEntry) => {
    try {
      await FsReveal(projectId, entry.path);
    } catch (e) {
      toast.error(String((e as { message?: string })?.message || e || "Could not reveal file"));
    }
  };

  const q = filter.trim().toLowerCase();
  const match = (entry: DirEntry) => !q || entry.name.toLowerCase().includes(q) || entry.path.toLowerCase().includes(q);

  const renderEntries = (entries: DirEntry[], depth: number): ReactNode =>
    entries.filter(match).map((entry) => {
      const isDir = entry.kind === "dir";
      const isOpen = expanded.has(entry.path);
      return (
        <div key={entry.path}>
          <FileTreeNode
            entry={entry}
            depth={depth}
            expanded={isOpen}
            selected={selectedPath === entry.path}
            onToggle={() => void toggle(entry.path)}
            onSelect={() => onSelectFile(entry.path)}
            onReveal={() => void handleReveal(entry)}
            onDelete={() => void handleDelete(entry)}
          />
          {isDir && isOpen ? renderEntries(children[entry.path] || [], depth + 1) : null}
        </div>
      );
    });

  if (loading && root.length === 0) {
    return <p className="px-3 py-2 text-[11px] text-muted-foreground">Loading…</p>;
  }

  if (root.length === 0) {
    return <p className="px-3 py-2 text-[11px] text-muted-foreground">No files</p>;
  }

  return <div className="min-h-0 flex-1 overflow-y-auto py-1">{renderEntries(root, 0)}</div>;
}
