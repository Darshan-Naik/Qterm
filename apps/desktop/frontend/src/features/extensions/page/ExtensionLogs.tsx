import { useEffect, useState } from "react";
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
  return (
    <pre className="max-h-48 overflow-auto rounded-lg bg-secondary/40 p-2 font-mono text-[11px] leading-relaxed text-muted-foreground">
      {lines.length === 0
        ? "No log lines yet."
        : lines.map((l) => `${l.ts ? formatTime(l.ts) : ""} [${l.level || "info"}] ${l.text}`).join("\n")}
    </pre>
  );
}
