import { useMemo, useState, type RefObject } from "react";
import { motion } from "motion/react";
import { useProviderUpdates } from "@/features/provider-updates";
import { updatable } from "@/features/provider-updates/providerUpdateModel";
import { showMachine } from "@/features/machines/shownMachine";
import { showSharedServer } from "@/features/shared-mcp/shownServer";
import { useAppUpdate } from "@/features/updates";
import { onArrowRowNav } from "@/lib/arrowRowNav";
import { follow } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { uiStore, useUI } from "@/store/ui";
import { goToSetting } from "./goToSetting";
import { NAV, type SettingsNavGroup } from "./nav";
import { searchSettings, type SettingHit } from "./searchSettings";
import { SettingsSearch } from "./SettingsSearch";
import { useSettingNeeds } from "./useSettingNeeds";

const GROUPS: { id: SettingsNavGroup; heading?: string }[] = [
  { id: "app" },
  { id: "agents", heading: "Agents" },
  { id: "workspace", heading: "Workspace" },
  { id: "system", heading: "System" },
];

const HAS_UPDATE = new Set(["available", "downloading", "ready"]);

function useUpdateCount(): number {
  const app = useAppUpdate();
  const providers = useProviderUpdates().data?.providers ?? [];
  return (app && HAS_UPDATE.has(app.status) ? 1 : 0) + updatable(providers).length;
}

/** The pages, and the search that finds any setting on them. */
export function SettingsSidebar({
  searchRef,
  scroller,
  onPicked,
  className,
}: {
  searchRef: RefObject<HTMLInputElement | null>;
  scroller: RefObject<HTMLElement | null>;
  /** A page was picked, the one shown already too. */
  onPicked: () => void;
  className?: string;
}) {
  const page = useUI((s) => s.settingsPage);
  const updates = useUpdateCount();
  const has = useSettingNeeds();
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const hits = useMemo(() => searchSettings(query, has), [query, has]);

  const search = (next: string) => {
    setQuery(next);
    setAt(0);
  };
  const pick = (hit: SettingHit) => {
    search("");
    onPicked();
    goToSetting(hit, () => scroller.current);
  };

  return (
    <nav
      aria-label="Settings pages"
      onKeyDown={onArrowRowNav}
      className={cn(
        "w-56 shrink-0 select-none overflow-y-auto border-r border-border/60 bg-sidebar/50 px-2 py-3 titlebar-no-drag narrow:w-full narrow:border-r-0",
        className
      )}
    >
      <SettingsSearch
        inputRef={searchRef}
        query={query}
        onQuery={search}
        hits={hits}
        at={Math.min(at, Math.max(0, hits.length - 1))}
        onAt={setAt}
        onPick={pick}
      />
      {query.trim()
        ? null
        : GROUPS.map((group) => (
            <div key={group.id} className="mb-4 space-y-0.5 last:mb-0">
              {group.heading ? (
                <div className="px-2.5 pb-1 text-meta font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                  {group.heading}
                </div>
              ) : null}
              {NAV.filter((item) => item.group === group.id).map(({ id, label, icon: Icon }) => {
                const active = page === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-current={active ? "page" : undefined}
                    onClick={() => {
                      // Picked again, it is the list of them.
                      if (id === "machines") showMachine("");
                      if (id === "mcp" || id === "machines") showSharedServer(null);
                      uiStore.set({ settingsPage: id });
                      onPicked();
                    }}
                    className={cn(
                      "relative isolate flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-1.5 pointer-coarse:min-h-10 text-left text-sm font-medium transition-colors focus-ring",
                      active ? "text-accent-foreground" : "text-foreground/85 hover:bg-hover",
                    )}
                  >
                    {/* One highlight that slides to the picked page. */}
                    {active ? (
                      <motion.span
                        layoutId="settings-nav-active"
                        transition={follow}
                        className="absolute inset-0 -z-10 rounded-md bg-accent"
                      />
                    ) : null}
                    <Icon className={cn("size-3.5 shrink-0", active ? "text-foreground" : "text-muted-foreground")} />
                    <span className="min-w-0 flex-1 truncate">{label}</span>
                    {id === "updates" && updates > 0 ? (
                      <span className="rounded-full bg-primary/15 px-1.5 py-px text-micro font-semibold tabular-nums text-primary">
                        {updates}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          ))}
    </nav>
  );
}
