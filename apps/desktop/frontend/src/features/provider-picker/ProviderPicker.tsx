import { useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Bot, Check, ChevronDown, Search, Settings2 } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { findInstall, useAgentInstalls } from "@/features/agent-installs";
import { AgentIcon } from "@/features/sidebar/AgentIcon";
import { providerLabel, providerStatus } from "@/lib/providers";
import { cn } from "@/lib/utils";
import { openSettings } from "@/store/ui";
import { statusDotClass, statusTextClass } from "./providerStatusClass";

/** One agent a picker can offer. */
export type ProviderOption = { id: string; name: string };

export type ProviderPickerProps = {
  providers: readonly ProviderOption[];
  value: string | null | undefined;
  onChange: (id: string) => void;
  /** A first row that stands for "no specific agent" (its value defaults to ""). */
  defaultOption?: { label: string; value?: string };
  /** Marks the user's default agent. */
  defaultProviderId?: string | null;
  renderExtra?: (provider: ProviderOption) => ReactNode;
  showManageLink?: boolean;
  align?: "start" | "center" | "end";
  side?: "top" | "bottom";
  ariaLabel?: string;
  placeholder?: string;
  /** `field` matches the form inputs beside it in a dialog. */
  size?: "sm" | "md" | "field";
  disabled?: boolean;
  /** Extra trigger classes. */
  className?: string;
  /** Replaces the trigger's own look, for surfaces with their own chip style. */
  triggerClassName?: string;
};

const SEARCH_MIN = 7;

const SIZE_CLASS = {
  sm: "h-7 px-2 text-xs",
  md: "h-8 px-2.5 text-[12.5px]",
  field: "h-9 rounded-lg border-input/90 px-3 text-[13px] font-normal shadow-xs hover:border-foreground/20",
} as const;

const DefaultTag = () => (
  <span className="shrink-0 rounded bg-muted px-1 py-px text-[9px] font-medium uppercase tracking-wider text-muted-foreground">
    default
  </span>
);

/** A searchable agent dropdown: icon, name and install status per row. */
export function ProviderPicker({
  providers,
  value,
  onChange,
  defaultOption,
  defaultProviderId,
  renderExtra,
  showManageLink = true,
  align = "start",
  side = "bottom",
  ariaLabel = "Agent",
  placeholder = "Pick an agent",
  size = "md",
  disabled,
  className,
  triggerClassName,
}: ProviderPickerProps) {
  const { data: installs } = useAgentInstalls();
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const defaultValue = defaultOption?.value ?? "";
  const onDefault = Boolean(defaultOption) && (value == null || value === defaultValue);
  const selected = onDefault ? null : (providers.find((p) => p.id === value) ?? null);
  // A saved pick that is no longer offered still shows what it is.
  const selectedName = selected?.name ?? (!onDefault && value ? providerLabel(value) : null);
  const selectedId = selected?.id ?? (!onDefault && value ? value : null);
  const selectedStatus = selectedId ? providerStatus(findInstall(installs, selectedId)) : null;

  const showSearch = providers.length >= SEARCH_MIN;
  const needle = query.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      needle
        ? providers.filter((p) => p.name.toLowerCase().includes(needle) || p.id.toLowerCase().includes(needle))
        : providers,
    [providers, needle]
  );
  const showDefaultRow = Boolean(defaultOption) && (!needle || defaultOption!.label.toLowerCase().includes(needle));

  // Keys typed in the search box stay there; arrows move into the list.
  const onSearchKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") return;
    e.stopPropagation();
    if (e.key === "ArrowDown" || e.key === "Enter") {
      e.preventDefault();
      listRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    }
  };

  return (
    <DropdownMenu
      onOpenChange={(open) => {
        if (!open) setQuery("");
        // The menu focuses itself on open; the search box takes it after.
        else if (showSearch) requestAnimationFrame(() => searchRef.current?.focus());
      }}
    >
      <DropdownMenuTrigger
        aria-label={ariaLabel}
        disabled={disabled}
        className={
          triggerClassName ??
          cn(
            "inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-md border border-border/60 bg-background/60 font-medium text-foreground transition-colors hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 data-[state=open]:bg-accent/50",
            SIZE_CLASS[size],
            className
          )
        }
      >
        {selectedId ? (
          <AgentIcon agent={selectedId} className="size-3.5 shrink-0" />
        ) : (
          <Bot className="size-3.5 shrink-0 text-muted-foreground" />
        )}
        <span className="truncate">{selectedName ?? defaultOption?.label ?? placeholder}</span>
        {selectedStatus && selectedStatus.tone !== "installed" ? (
          <span
            className={cn("size-1.5 shrink-0 rounded-full", statusDotClass(selectedStatus.tone))}
            title={selectedStatus.label}
            aria-hidden
          />
        ) : null}
        {selectedId && selectedId === defaultProviderId ? <DefaultTag /> : null}
        <ChevronDown className="ml-auto size-3.5 shrink-0 text-muted-foreground" />
      </DropdownMenuTrigger>

      <DropdownMenuContent
        align={align}
        side={side}
        className="max-h-80 w-64 overflow-y-auto"
      >
        {showSearch ? (
          <div className="sticky top-0 z-10 -mx-1 -mt-1 mb-1 border-b border-border/60 bg-popover p-1.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                ref={searchRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={onSearchKey}
                placeholder="Search agents…"
                aria-label="Search agents"
                className="h-7 w-full rounded border border-input bg-background/80 pl-7 pr-2 text-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              />
            </div>
          </div>
        ) : null}

        <div ref={listRef}>
          {showDefaultRow && defaultOption ? (
            <>
              <DropdownMenuItem onSelect={() => onChange(defaultValue)}>
                <Bot className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate font-medium">{defaultOption.label}</span>
                {onDefault ? <Check className="size-3.5 shrink-0 text-primary" /> : null}
              </DropdownMenuItem>
              {filtered.length > 0 ? <DropdownMenuSeparator /> : null}
            </>
          ) : null}

          {filtered.length === 0 ? (
            <div className="px-2 py-3 text-center text-[11.5px] text-muted-foreground">
              {providers.length === 0 ? "No agents installed" : "No matching agents"}
            </div>
          ) : (
            filtered.map((p) => {
              const status = providerStatus(findInstall(installs, p.id));
              return (
                <DropdownMenuItem key={p.id} onSelect={() => onChange(p.id)}>
                  <AgentIcon agent={p.id} className="size-4 shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate font-medium">{p.name}</span>
                      {p.id === defaultProviderId ? <DefaultTag /> : null}
                    </span>
                    <span className={cn("flex items-center gap-1 text-[10.5px]", statusTextClass(status.tone))}>
                      <span className={cn("size-1.5 shrink-0 rounded-full", statusDotClass(status.tone))} aria-hidden />
                      <span className="truncate">{status.label}</span>
                    </span>
                  </span>
                  {renderExtra ? <span className="shrink-0">{renderExtra(p)}</span> : null}
                  {!onDefault && p.id === value ? <Check className="size-3.5 shrink-0 text-primary" /> : null}
                </DropdownMenuItem>
              );
            })
          )}
        </div>

        {showManageLink ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => openSettings("agent")} className="text-xs text-muted-foreground">
              <Settings2 className="size-3.5 shrink-0" />
              <span>Manage providers…</span>
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
