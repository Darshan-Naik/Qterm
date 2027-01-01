import { ChevronRight, MoreHorizontal, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { AgentToolRow, type AgentToolItem } from "./AgentToolRow";
import { InstalledPluginMenu } from "./InstalledPluginMenu";
import { revealTool } from "./revealTool";
import { useCollapsedSections } from "./useCollapsedSections";
import { type MarketplaceSection, type ToolsCaps } from "./agentToolsModel";

export type AgentToolsMarketplaceTabProps = {
  caps: ToolsCaps;
  loading: boolean;
  busy: boolean;
  sections: MarketplaceSection[];
  /** The newer version of an installed plugin, when there is one. */
  latestOf: (pluginId: string) => string | undefined;
  searching: boolean;
  showAddMarketplace: boolean;
  marketplaceSource: string;
  showQuickInstall: boolean;
  quickSource: string;
  onToggleAddMarketplace: () => void;
  onMarketplaceSourceChange: (value: string) => void;
  onAddMarketplace: () => void;
  onToggleQuickInstall: () => void;
  onQuickSourceChange: (value: string) => void;
  onInstallPlugin: (source: string) => void;
  onUpdate: (tool: AgentToolItem) => void;
  /** Refreshes every marketplace; absent when the agent can't. */
  onUpdateAll?: () => void;
  updatingAll: boolean;
  onUninstall: (tool: AgentToolItem) => void;
};

export function AgentToolsMarketplaceTab({
  caps,
  loading,
  busy,
  sections,
  latestOf,
  searching,
  showAddMarketplace,
  marketplaceSource,
  showQuickInstall,
  quickSource,
  onToggleAddMarketplace,
  onMarketplaceSourceChange,
  onAddMarketplace,
  onToggleQuickInstall,
  onQuickSourceChange,
  onInstallPlugin,
  onUpdate,
  onUpdateAll,
  updatingAll,
  onUninstall,
}: AgentToolsMarketplaceTabProps) {
  const { isCollapsed, toggle } = useCollapsedSections(searching);
  // A search shows only the marketplaces it found something in.
  const shown = searching ? sections.filter((s) => s.items.length > 0) : sections;
  const canUpdateAll = !!onUpdateAll && sections.some((s) => s.meta);
  return (
    <div className="space-y-4 px-5 py-4">
      {caps.install || canUpdateAll ? (
        <div className="flex flex-wrap items-center gap-2">
          {caps.install ? (
            <>
              <Button
                variant="secondary"
                onClick={onToggleAddMarketplace}
              >
                {showAddMarketplace ? "Cancel" : "Add marketplace"}
              </Button>
              <Button
                variant="ghost"
                className="text-muted-foreground"
                onClick={onToggleQuickInstall}
              >
                {showQuickInstall ? "Cancel" : "Install by id"}
              </Button>
            </>
          ) : null}
          {canUpdateAll ? (
            <Button
              variant="ghost"
              className="ml-auto text-muted-foreground"
              disabled={busy || updatingAll}
              onClick={onUpdateAll}
            >
              <RefreshCw className={cn("size-3.5", updatingAll && "animate-spin")} />
              Update all
            </Button>
          ) : null}
        </div>
      ) : null}

      {showAddMarketplace ? (
        <div className="flex flex-wrap gap-2">
          <Input
            value={marketplaceSource}
            onChange={(e) => onMarketplaceSourceChange(e.target.value)}
            placeholder="owner/repo"
            className="min-w-[14rem] flex-1"
            disabled={busy}
            onKeyDown={(e) => {
              if (e.key === "Enter") onAddMarketplace();
            }}
          />
          <Button
            variant="secondary"
            disabled={busy || !marketplaceSource.trim()}
            onClick={onAddMarketplace}
          >
            Add
          </Button>
        </div>
      ) : null}

      {showQuickInstall ? (
        <div className="flex flex-wrap gap-2">
          <Input
            value={quickSource}
            onChange={(e) => onQuickSourceChange(e.target.value)}
            placeholder={caps.installPlaceholder || "name@marketplace"}
            className="min-w-[14rem] flex-1"
            disabled={busy}
            onKeyDown={(e) => {
              if (e.key === "Enter") onInstallPlugin(quickSource);
            }}
          />
          <Button
            variant="secondary"
            disabled={busy || !quickSource.trim()}
            onClick={() => onInstallPlugin(quickSource)}
          >
            Install
          </Button>
        </div>
      ) : null}

      {shown.length === 0 ? (
        <p className="py-6 text-sm text-muted-foreground">
          {loading ? "Loading…" : searching ? "No plugins match." : "No marketplaces yet. Add one to browse plugins."}
        </p>
      ) : (
        <div className="space-y-2">
          {shown.map((section) => {
            const openSection = !isCollapsed(section.name);
            // Where it comes from. Its folder on this Mac says nothing of that.
            const { source: origin, path: folder } = section.meta ?? {};
            const own = section.items.filter((tool) => !tool.available).length;
            return (
              <div
                key={section.name}
                className="overflow-hidden rounded-lg border border-border/60 bg-card/40"
              >
                <div className="flex items-center gap-1 border-b border-border/40 bg-secondary/20 px-2 py-1.5">
                  <button
                    type="button"
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-1 text-left transition-colors hover:bg-hover focus-ring"
                    aria-expanded={openSection}
                    onClick={() => toggle(section.name)}
                  >
                    <ChevronRight
                      className={cn(
                        "size-3.5 shrink-0 text-muted-foreground transition-transform",
                        openSection && "rotate-90",
                      )}
                    />
                    <span className="truncate text-sm font-medium">{section.name}</span>
                    {origin && origin !== section.name && origin !== folder ? (
                      <span className="min-w-0 truncate text-meta text-muted-foreground">{origin}</span>
                    ) : null}
                    <span
                      className="ml-0.5 shrink-0 rounded-full bg-muted px-1.5 text-micro tabular-nums text-muted-foreground"
                      title={`${own} of ${section.items.length} installed`}
                    >
                      {own}/{section.items.length}
                    </span>
                  </button>
                  {section.meta && (caps.update || caps.uninstall || section.meta.path) ? (
                    <DropdownMenu modal={false}>
                      <DropdownMenuTrigger asChild>
                        <IconButton size="md" label={`${section.name} actions`} disabled={busy}>
                          <MoreHorizontal />
                        </IconButton>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="min-w-[9.5rem]">
                        {caps.update ? (
                          <DropdownMenuItem
                            disabled={busy}
                            onSelect={() => onUpdate(section.meta!)}
                          >
                            Update
                          </DropdownMenuItem>
                        ) : null}
                        {section.meta.path ? (
                          <DropdownMenuItem onSelect={() => revealTool(section.meta!.path!)}>
                            Reveal in Finder
                          </DropdownMenuItem>
                        ) : null}
                        {caps.uninstall && (caps.update || section.meta.path) ? <DropdownMenuSeparator /> : null}
                        {caps.uninstall ? (
                          <DropdownMenuItem
                            disabled={busy}
                            tone="danger"
                            onSelect={() => onUninstall(section.meta!)}
                          >
                            Remove
                          </DropdownMenuItem>
                        ) : null}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  ) : null}
                </div>

                {openSection ? (
                  section.items.length === 0 ? (
                    <div className="px-4 py-5 text-xs text-muted-foreground">
                      {caps.browse
                        ? "No catalog items match."
                        : "Catalog browse isn’t available. Use Install by id."}
                    </div>
                  ) : (
                    <div className="divide-y divide-border/40">
                      {section.items.slice(0, 60).map((tool) => (
                        <AgentToolRow
                          key={`${tool.kind}:${tool.id}`}
                          tool={tool}
                          canInstall={!!caps.install}
                          busy={busy}
                          onInstall={() => onInstallPlugin(tool.id)}
                          action={
                            tool.available || tool.system ? undefined : (
                              <InstalledPluginMenu
                                name={tool.name}
                                latestVersion={latestOf(tool.id)}
                                busy={busy}
                                onUpdate={caps.update ? () => onUpdate(tool) : undefined}
                                onUninstall={caps.uninstall ? () => onUninstall(tool) : undefined}
                              />
                            )
                          }
                        />
                      ))}
                      {section.items.length > 60 ? (
                        <div className="px-4 py-3 text-xs text-muted-foreground">
                          Showing 60 of {section.items.length}. Refine search to narrow results.
                        </div>
                      ) : null}
                    </div>
                  )
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
