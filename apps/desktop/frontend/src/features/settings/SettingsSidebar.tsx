import { cn } from "@/lib/utils";
import { uiStore, useUI, type SettingsPage } from "@/store/ui";
import { NAV, type SettingsNavGroup } from "./nav";

const GROUPS: { id: SettingsNavGroup; heading?: string }[] = [
  { id: "agents", heading: "Agents" },
  { id: "general", heading: "General" },
  { id: "tools", heading: "Extensions & App" },
];

export function SettingsSidebar({
  filteredNav,
}: {
  filteredNav: typeof NAV;
}) {
  const page = useUI((s) => s.settingsPage);

  return (
    <aside className="flex w-52 shrink-0 flex-col select-none border-r border-border/60 bg-sidebar/50 px-2 py-3 text-sidebar-foreground titlebar-no-drag">
      <nav className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto" aria-label="Settings sections">
        {filteredNav.length === 0 ? (
          <p className="px-2.5 py-2 text-[12px] text-muted-foreground">No matches</p>
        ) : (
          GROUPS.map((group) => {
            const items = filteredNav.filter((item) => item.group === group.id);
            if (items.length === 0) return null;
            return (
              <div key={group.id} className="space-y-0.5">
                {group.heading ? (
                  <div className="px-2.5 pb-1 pt-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground/65">
                    {group.heading}
                  </div>
                ) : null}
                {items.map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    className={cn(
                      "flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-[12.5px] text-sidebar-foreground/85 transition-colors hover:bg-sidebar-accent/60 hover:text-sidebar-foreground",
                      page === id && "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                    )}
                    onClick={() => uiStore.set({ settingsPage: id as SettingsPage })}
                  >
                    <Icon className="size-3.5 shrink-0 opacity-70" />
                    <span className="truncate">{label}</span>
                  </button>
                ))}
              </div>
            );
          })
        )}
      </nav>
    </aside>
  );
}
