import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Ban, Copy, X } from "lucide-react";
import { BrowserClearLogs, BrowserGetConsoleLog, BrowserGetNetworkLog } from "../../../wailsjs/go/main/App";
import { IconButton } from "@/components/ui/icon-button";
import { FIELD } from "@/components/ui/surfaces";
import { useDragResize } from "@/hooks/useDragResize";
import { readDeviceNumber, writeDevice } from "@/lib/deviceStore";
import { cn } from "@/lib/utils";
import { ConsoleList } from "./ConsoleList";
import { isConsoleError, isConsoleProblem, matchesConsole } from "./consoleLog";
import { copyText } from "./copyText";
import { InspectorMenu } from "./InspectorMenu";
import { InspectorTabs, type InspectorView } from "./InspectorTabs";
import { logLayout } from "./logColumns";
import { NetworkList } from "./NetworkList";
import { isFailedRequest, matchesRequest } from "./networkLog";
import { NetworkRequestDetails } from "./NetworkRequestDetails";
import { useTabLog } from "./useTabLog";

const HEIGHT_KEY = "qterm.browserInspectorHeight";
const MIN_HEIGHT = 140;
const MAX_HEIGHT = 480;
const DEFAULT_HEIGHT = 260;

const loadNetwork = async (tabId: string) => (await BrowserGetNetworkLog(tabId)) ?? [];
const loadConsole = async (tabId: string) => (await BrowserGetConsoleLog(tabId)) ?? [];

type BrowserInspectorProps = {
  tabId: string;
  /** False while another tab of its pane is in front. */
  shown: boolean;
  onClose: () => void;
};

/** Under the page: what it asked the network for, and what it logged. */
export function BrowserInspector({ tabId, shown, onClose }: BrowserInspectorProps) {
  const [view, setView] = useState<InspectorView>("network");
  const network = useTabLog(tabId, loadNetwork, shown);
  const logged = useTabLog(tabId, loadConsole, shown);
  const [filter, setFilter] = useState("");
  const [errorsOnly, setErrorsOnly] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [height, setHeight] = useState(() => readDeviceNumber(HEIGHT_KEY, DEFAULT_HEIGHT, MIN_HEIGHT, MAX_HEIGHT));
  const heightRef = useRef(height);
  heightRef.current = height;
  const { onPointerDown } = useDragResize({
    axis: "y",
    direction: -1,
    min: MIN_HEIGHT,
    max: () => {
      const panel = box.current?.parentElement?.getBoundingClientRect().height ?? 720;
      return Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, Math.floor(panel * 0.65)));
    },
    getValue: () => heightRef.current,
    onChange: setHeight,
    onEnd: (px) => writeDevice(HEIGHT_KEY, String(Math.round(px))),
  });

  useEffect(() => {
    if (!box.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => setOpenId(null), [tabId]);

  const layout = logLayout(width);
  const needle = filter.trim().toLowerCase();
  const requests = useMemo(
    () => network.entries.filter((e) => (!errorsOnly || isFailedRequest(e)) && matchesRequest(e, needle)),
    [network.entries, needle, errorsOnly]
  );
  const lines = useMemo(
    () => logged.entries.filter((e) => (!errorsOnly || isConsoleProblem(e)) && matchesConsole(e, needle)),
    [logged.entries, needle, errorsOnly]
  );
  const errors = useMemo(
    () => ({
      network: network.entries.filter(isFailedRequest).length,
      console: logged.entries.filter(isConsoleError).length,
    }),
    [network.entries, logged.entries]
  );
  const problems = view === "network" ? errors.network : logged.entries.filter(isConsoleProblem).length;
  const open = view === "network" && openId ? network.entries.find((e) => e.id === openId) : undefined;

  const show = (next: InspectorView) => {
    setView(next);
    setOpenId(null);
  };
  const toggleErrors = () => setErrorsOnly((on) => !on);
  const clear = () => {
    (view === "network" ? network : logged).setEntries([]);
    void BrowserClearLogs(tabId, view).catch(() => {});
  };

  return (
    <div
      ref={box}
      style={{ height }}
      className="relative flex shrink-0 flex-col border-t border-border/60 bg-panel text-xs"
    >
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize inspector"
        onPointerDown={onPointerDown}
        className="absolute inset-x-0 -top-0.5 z-10 h-1.5 cursor-row-resize transition-colors hover:bg-primary/40"
      />
      <div className="flex h-8 min-w-0 shrink-0 items-center gap-1.5 border-b border-border/60 bg-sidebar/40 px-2">
        {open ? (
          <>
            <IconButton label="Back to all requests" onClick={() => setOpenId(null)}>
              <ArrowLeft />
            </IconButton>
            <span className="min-w-0 flex-1 truncate font-mono text-muted-foreground" title={open.url}>
              {open.method} {open.url}
            </span>
            <IconButton label="Copy URL" onClick={() => copyText(open.url, "URL")}>
              <Copy />
            </IconButton>
          </>
        ) : (
          <>
            {layout.foldTabs ? null : <InspectorTabs view={view} errors={errors} onView={show} />}
            <input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder={view === "network" ? "Filter requests" : "Filter console"}
              aria-label={view === "network" ? "Filter requests" : "Filter console"}
              className={cn(FIELD, "h-6 min-w-0 flex-1 px-2 text-xs")}
            />
            {layout.foldActions ? (
              <InspectorMenu
                view={view}
                errors={errors}
                withViews={layout.foldTabs}
                errorsOnly={errorsOnly}
                problems={problems}
                onView={show}
                onErrorsOnly={toggleErrors}
                onClear={clear}
              />
            ) : (
              <>
                <button
                  type="button"
                  aria-pressed={errorsOnly}
                  title={view === "network" ? "Failed requests only" : "Errors and warnings only"}
                  onClick={toggleErrors}
                  className={cn(
                    "h-6 shrink-0 rounded-md px-2 text-meta font-medium transition-colors focus-ring",
                    errorsOnly
                      ? "bg-accent text-accent-foreground"
                      : "text-muted-foreground hover:bg-hover hover:text-foreground"
                  )}
                >
                  Errors{problems > 0 ? ` (${problems})` : ""}
                </button>
                <IconButton label={view === "network" ? "Clear network log" : "Clear console"} onClick={clear}>
                  <Ban />
                </IconButton>
              </>
            )}
          </>
        )}
        <IconButton label="Close inspector" onClick={onClose}>
          <X />
        </IconButton>
      </div>
      {open ? (
        <NetworkRequestDetails tabId={tabId} entry={open} />
      ) : view === "network" ? (
        <NetworkList
          entries={requests}
          any={network.entries.length > 0}
          layout={layout}
          onOpen={(entry) => setOpenId(entry.id)}
        />
      ) : (
        <ConsoleList entries={lines} any={logged.entries.length > 0} />
      )}
    </div>
  );
}
