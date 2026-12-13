import { useEffect, useState } from "react";
import { Globe } from "lucide-react";
import { displayUrl } from "./address";
import { recentHistory } from "./actions";
import type { BrowserHistoryEntry } from "./types";

type BrowserStartPageProps = {
  onOpen: (url: string) => void;
};

/** An empty tab: recent pages to go back to. */
export function BrowserStartPage({ onOpen }: BrowserStartPageProps) {
  const [rows, setRows] = useState<BrowserHistoryEntry[]>(() => recentHistory(() => {}));
  useEffect(() => {
    setRows(recentHistory(setRows));
  }, []);
  const recent = rows.slice(0, 12);
  return (
    <div className="absolute inset-0 overflow-y-auto bg-sidebar px-3 py-4">
      {recent.length === 0 ? (
        <p className="px-1 text-[12px] text-muted-foreground">Type a URL or search above.</p>
      ) : (
        <>
          <div className="mb-2 px-1 text-[10.5px] font-medium uppercase tracking-wide text-muted-foreground">Recent</div>
          <ul className="space-y-0.5">
            {recent.map((row) => (
              <li key={row.url}>
                <button
                  type="button"
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-accent/60"
                  onClick={() => onOpen(row.url)}
                >
                  <Globe className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12px] leading-snug">{row.title || displayUrl(row.url)}</span>
                    <span className="block truncate text-[10.5px] text-muted-foreground">{displayUrl(row.url)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
