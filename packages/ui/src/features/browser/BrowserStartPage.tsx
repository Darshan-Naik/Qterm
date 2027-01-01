import { Globe } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { useBrowserHistory } from "./history";
import { HistoryRow } from "./HistoryRow";

const SHOWN = 12;

type BrowserStartPageProps = {
  onOpen: (url: string) => void;
};

/** An empty tab: recent pages to go back to. */
export function BrowserStartPage({ onOpen }: BrowserStartPageProps) {
  const recent = useBrowserHistory(true).slice(0, SHOWN);
  return (
    <div className="absolute inset-0 overflow-y-auto bg-panel">
      {recent.length === 0 ? (
        <EmptyState
          icon={Globe}
          title="Open a page"
          description="Type a URL, a localhost port or a search in the address bar."
        />
      ) : (
        <div className="mx-auto flex min-h-full w-full max-w-lg flex-col justify-center gap-1.5 px-4 py-6">
          <h3 className="px-2 text-meta font-semibold uppercase tracking-[0.1em] text-muted-foreground">Recent</h3>
          <ul>
            {recent.map((row) => (
              <HistoryRow key={row.url} row={row} onOpen={onOpen} />
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
