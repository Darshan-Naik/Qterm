import { useEffect, useMemo, useState } from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { handleTitlebarDoubleClick } from "@/lib/window";
import { UpdatesPage } from "@/features/updates";
import { uiStore, useUI } from "@/store/ui";
import { NAV } from "./nav";
import { SettingsSidebar } from "./SettingsSidebar";
import { ExtensionsPage } from "@/features/extensions";
import { AppearancePage } from "./pages/AppearancePage";
import { TerminalPage } from "./pages/TerminalPage";
import { AgentPage } from "./pages/AgentPage";
import { ShortcutsPage } from "./pages/ShortcutsPage";
import { SnippetsPage } from "./pages/SnippetsPage";
import { MemoryPage } from "./pages/MemoryPage";
import { TeamsPage } from "./pages/TeamsPage";
import { InstructionsPage } from "./pages/InstructionsPage";
import { PermissionsPage } from "./pages/PermissionsPage";
import { AccountPage } from "./pages/AccountPage";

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

  useEffect(() => {
    if (!filteredNav.some((n) => n.id === page) && filteredNav[0]) {
      uiStore.set({ settingsPage: filteredNav[0].id });
    }
  }, [filteredNav, page]);

  return (
    <div className="flex h-full min-h-0 w-full min-w-0 bg-background text-foreground">
      <SettingsSidebar query={query} onQueryChange={setQuery} filteredNav={filteredNav} />

      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <div className="h-[var(--titlebar-height)] shrink-0 titlebar-drag" aria-hidden onDoubleClick={handleTitlebarDoubleClick} />
        <ScrollArea className="min-h-0 flex-1">
          <div className="mx-auto w-full max-w-[640px] px-8 pb-16 pt-4">
            {page === "account" && <AccountPage />}
            {page === "appearance" && <AppearancePage />}
            {page === "permissions" && <PermissionsPage />}
            {page === "terminal" && <TerminalPage />}
            {page === "shortcuts" && <ShortcutsPage />}
            {page === "snippets" && <SnippetsPage />}
            {page === "agent" && <AgentPage />}
            {page === "teams" && <TeamsPage />}
            {page === "instructions" && <InstructionsPage />}
            {page === "memory" && <MemoryPage />}
            {page === "extensions" && <ExtensionsPage />}
            {page === "updates" && <UpdatesPage />}
          </div>
        </ScrollArea>
      </div>
    </div>
  );
}
