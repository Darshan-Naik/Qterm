import { useEffect, useState } from "react";
import { ScrollText } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { formatTime } from "@/lib/formatTime";
import { AppExtensionLogs } from "../api";
import type { ExtensionInfo, ExtensionLogLine } from "../types";

/** The background script's log, newest last. */
export function ExtensionLogs({ ext }: { ext: ExtensionInfo }) {
  const [lines, setLines] = useState<ExtensionLogLine[]>(ext.logs ?? []);
  useEffect(() => {
    let alive = true;
    void AppExtensionLogs(ext.id)
      .then((next) => alive && setLines(next))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [ext.id, ext.logs]);
  if (lines.length === 0) return <EmptyState look="inline" icon={ScrollText} title="Nothing logged yet" />;
  return (
    <pre className="max-h-48 shrink-0 select-text overflow-auto whitespace-pre-wrap break-words rounded-md bg-muted/40 p-3 font-mono text-meta leading-relaxed text-muted-foreground">
      {lines.map((l) => `${l.ts ? formatTime(l.ts) : ""} [${l.level || "info"}] ${l.text}`).join("\n")}
    </pre>
  );
}
