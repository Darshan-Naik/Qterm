import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { SearchMcpDirectory } from "./api";
import type { DirectoryEntry } from "./types";

const DEBOUNCE_MS = 300;

function normalizeEntry(raw: Record<string, unknown>): DirectoryEntry {
  const config = (raw.config ?? raw.Config) as DirectoryEntry["config"];
  return {
    id: String(raw.id ?? raw.ID ?? ""),
    name: String(raw.name ?? raw.Name ?? ""),
    title: String(raw.title ?? raw.Title ?? raw.name ?? raw.Name ?? ""),
    description: String(raw.description ?? raw.Description ?? ""),
    url: raw.url || raw.URL ? String(raw.url ?? raw.URL) : undefined,
    config: config ?? null,
    required: (raw.required ?? raw.Required) as string[] | undefined,
  };
}

export function McpDirectoryDialog({
  open,
  onOpenChange,
  onAdd,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAdd: (entry: DirectoryEntry) => void;
}) {
  const [query, setQuery] = useState("");
  const [entries, setEntries] = useState<DirectoryEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setEntries([]);
    setSearched(false);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const handle = window.setTimeout(() => {
      void (async () => {
        setLoading(true);
        try {
          const res = await SearchMcpDirectory(query.trim());
          if (cancelled) return;
          if (!res?.ok) {
            toast.error(res?.error || "Directory search failed");
            setEntries([]);
          } else {
            const list = Array.isArray(res.entries) ? res.entries : [];
            setEntries(list.map((e) => normalizeEntry(e as unknown as Record<string, unknown>)));
          }
          setSearched(true);
        } catch (e: unknown) {
          if (!cancelled) {
            toast.error(e instanceof Error ? e.message : String(e || "Directory search failed"));
            setEntries([]);
            setSearched(true);
          }
        } finally {
          if (!cancelled) setLoading(false);
        }
      })();
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [open, query]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showClose size="lg" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>MCP directory</DialogTitle>
          <DialogDescription>Search the public registry and review the config before saving.</DialogDescription>
        </DialogHeader>
        <div className="shrink-0 border-b border-border/60 px-5 py-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search servers"
              aria-label="Search servers"
              className="pl-8"
              autoFocus
            />
          </div>
        </div>
        <DialogBody className="p-0">
          {loading && entries.length === 0 ? (
            <p className="px-5 py-10 text-xs text-muted-foreground">Searching…</p>
          ) : entries.length === 0 ? (
            searched ? (
              <EmptyState
                look="compact"
                icon={Search}
                title={query.trim() ? "No servers match" : "No servers returned"}
                description={query.trim() ? "Try another name." : "Try a search term."}
              />
            ) : (
              <p className="px-5 py-10 text-xs text-muted-foreground">Searching…</p>
            )
          ) : (
            <div className="divide-y divide-border/40">
              {entries.map((entry) => (
                <div
                  key={entry.id || entry.name}
                  className="flex items-start gap-3 px-5 py-3.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">
                      {entry.title || entry.name}
                    </div>
                    {entry.description ? (
                      <p className="mt-0.5 line-clamp-2 text-xs leading-snug text-muted-foreground">
                        {entry.description}
                      </p>
                    ) : null}
                    <div className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 text-meta text-muted-foreground">
                      {entry.name ? <span className="font-mono">{entry.name}</span> : null}
                      {entry.config?.type ? <span>{entry.config.type}</span> : null}
                      {(entry.required?.length || 0) > 0 ? (
                        <span>Needs {entry.required!.join(", ")}</span>
                      ) : null}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    className="shrink-0"
                    disabled={!entry.config}
                    onClick={() => {
                      if (!entry.config) {
                        toast.error("This entry has no installable config");
                        return;
                      }
                      onAdd(entry);
                    }}
                  >
                    Add
                  </Button>
                </div>
              ))}
            </div>
          )}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
