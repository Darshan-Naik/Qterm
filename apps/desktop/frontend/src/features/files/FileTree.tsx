import { useCallback, useEffect, useState, type ReactNode } from "react";
import { FsReadDir } from "../../../wailsjs/go/main/App";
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

  const loadRoot = useCallback(async () => {
    setLoading(true);
    try {
      const entries = (await FsReadDir(projectId, "")) as DirEntry[];
      setRoot(entries || []);
    } catch {
      setRoot([]);
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void loadRoot();
  }, [loadRoot, reloadToken]);

  const toggle = async (path: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
    if (!children[path]) {
      try {
        const entries = (await FsReadDir(projectId, path)) as DirEntry[];
        setChildren((prev) => ({ ...prev, [path]: entries || [] }));
      } catch {
        setChildren((prev) => ({ ...prev, [path]: [] }));
      }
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
