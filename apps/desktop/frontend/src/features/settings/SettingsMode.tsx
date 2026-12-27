import { lazy, Suspense, useMemo, useState } from "react";
import { ArrowLeft, Search, X } from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import { handleTitlebarDoubleClick } from "@/lib/window";
import { closeSettings, uiStore, useUI, type SettingsPage } from "@/store/ui";
import { NAV } from "./nav";
import { SettingsSidebar } from "./SettingsSidebar";

const UpdatesPage = lazy(() => import("@/features/updates/UpdatesPage").then((m) => ({ default: m.UpdatesPage })));
const ExtensionsPage = lazy(() =>
  import("@/features/extensions/ExtensionsPage").then((m) => ({ default: m.ExtensionsPage }))
);
const AppearancePage = lazy(() => import("./pages/AppearancePage").then((m) => ({ default: m.AppearancePage })));
const TerminalPage = lazy(() => import("./pages/TerminalPage").then((m) => ({ default: m.TerminalPage })));
const BrowserPage = lazy(() => import("./pages/BrowserPage").then((m) => ({ default: m.BrowserPage })));
const AgentPage = lazy(() => import("./pages/AgentPage").then((m) => ({ default: m.AgentPage })));
const ShortcutsPage = lazy(() => import("./pages/ShortcutsPage").then((m) => ({ default: m.ShortcutsPage })));
const SnippetsPage = lazy(() => import("./pages/SnippetsPage").then((m) => ({ default: m.SnippetsPage })));
const MemoryPage = lazy(() => import("./pages/MemoryPage").then((m) => ({ default: m.MemoryPage })));
const OrchestratorsPage = lazy(() =>
  import("./pages/OrchestratorsPage").then((m) => ({ default: m.OrchestratorsPage }))
);
const InstructionsPage = lazy(() =>
  import("./pages/InstructionsPage").then((m) => ({ default: m.InstructionsPage }))
);
const PermissionsPage = lazy(() => import("./pages/PermissionsPage").then((m) => ({ default: m.PermissionsPage })));
const AccountPage = lazy(() => import("./pages/AccountPage").then((m) => ({ default: m.AccountPage })));

export function SettingsMode() {
  const page = useUI((s) => s.settingsPage);
  const [query, setQuery] = useState("");

  const filteredNav = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return NAV;
    return NAV.filter(
      (n) => n.label.toLowerCase().includes(q) || n.keywords.includes(q)
    );
  }, [query]);

  const wide = page === "memory" || page === "agent" || page === "extensions";

  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-col bg-panel text-foreground">
      <header
        className="grid h-[var(--titlebar-height)] shrink-0 grid-cols-[minmax(max-content,1fr)_auto_minmax(max-content,1fr)] items-center gap-3 border-b border-border/60 bg-titlebar pr-3 transition-[padding] duration-200 ease-out titlebar-drag"
        style={{ paddingLeft: "var(--traffic-inset)" }}
        onDoubleClick={handleTitlebarDoubleClick}
      >
        <div className="flex items-center">
          <button
            type="button"
            className="flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-2 text-[12.5px] text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground titlebar-no-drag"
            onClick={() => closeSettings()}
          >
            <ArrowLeft className="size-3.5" />
            <span>Back</span>
            <kbd className="ml-0.5 rounded border border-border/70 bg-background/60 px-1 py-px font-mono text-[10px] text-muted-foreground">
              Esc
            </kbd>
          </button>
        </div>
        <span className="select-none text-[12.5px] font-medium text-foreground/90">Settings</span>
        <div className="flex justify-end">
          <div className="relative w-44 titlebar-no-drag">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground/60" />
            <input
              value={query}
              onChange={(e) => {
                const next = e.target.value;
                setQuery(next);
                const q = next.trim().toLowerCase();
                if (q) {
                  const match = NAV.find(
                    (n) => n.label.toLowerCase().includes(q) || n.keywords.includes(q)
                  );
                  if (match && match.id !== page) {
                    uiStore.set({ settingsPage: match.id as SettingsPage });
                  }
                }
              }}
              placeholder="Search settings"
              aria-label="Search settings"
              className="h-7 w-full rounded-md border border-border/60 bg-background/60 pl-8 pr-6 text-[12px] text-foreground outline-none placeholder:text-muted-foreground/60 focus:border-primary/50"
            />
            {query ? (
              <button
                type="button"
                aria-label="Clear settings search"
                onClick={() => setQuery("")}
                className="absolute right-1.5 top-1/2 flex size-4 -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:text-foreground"
              >
                <X className="size-3" />
              </button>
            ) : null}
          </div>
        </div>
      </header>

      <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
        <SettingsSidebar filteredNav={filteredNav} />

        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-panel">
          <ScrollArea className="min-h-0 flex-1">
            <div
              className={cn(
                "mx-auto w-full px-6 pb-16 pt-7",
                wide ? "max-w-4xl" : "max-w-3xl"
              )}
            >
              <Suspense fallback={null}>
                {page === "account" && <AccountPage />}
                {page === "appearance" && <AppearancePage />}
                {page === "permissions" && <PermissionsPage />}
                {page === "terminal" && <TerminalPage />}
                {page === "browser" && <BrowserPage />}
                {page === "shortcuts" && <ShortcutsPage />}
                {page === "snippets" && <SnippetsPage />}
                {page === "agent" && <AgentPage />}
                {page === "orchestrators" && <OrchestratorsPage />}
                {page === "instructions" && <InstructionsPage />}
                {page === "memory" && <MemoryPage />}
                {page === "extensions" && <ExtensionsPage />}
                {page === "updates" && <UpdatesPage />}
              </Suspense>
            </div>
          </ScrollArea>
        </div>
      </div>
    </div>
  );
}
