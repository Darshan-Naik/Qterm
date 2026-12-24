import { useMemo, useRef, useState, type ReactNode } from "react";
import { Bot, Check, ChevronDown, Search, Settings2 } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { AgentIcon } from "@/features/sidebar/AgentIcon";
import type { AgentAdapter } from "@/hooks/useAgentAdapters";
import type { AgentStatusTone } from "@/lib/agentStatus";
import { providerLabel } from "@/lib/providers";
import { cn } from "@/lib/utils";
import { openSettings } from "@/store/ui";
import { matchProviders, SEARCH_FROM } from "./matchProviders";

type ProviderPickerProps = {
  /** The agents on offer; `useAgentAdapters` lists the ones in use. */
  providers: readonly AgentAdapter[];
  value: string;
  onChange: (adapterId: string) => void;
  /** A first choice that names no agent, such as "Default", with value "". */
  unsetLabel?: string;
  /** Marked as the user's default. */
  defaultId?: string;
  /** Extra detail at the end of an agent's row. */
  renderExtra?: (provider: AgentAdapter) => ReactNode;
  /** "field" sits in a form, "chip" in a toolbar. */
  look?: "field" | "chip";
  /** Offer the way to Settings › Providers. */
  manage?: boolean;
  align?: "start" | "center" | "end";
  side?: "top" | "bottom";
  label?: string;
  disabled?: boolean;
  className?: string;
};

const LOOKS = {
  field:
    "h-8 rounded-lg border border-input/90 bg-background/60 px-2.5 text-[12.5px] text-foreground shadow-xs hover:border-foreground/20 hover:bg-background/80",
  chip: "h-7 rounded-md px-2 text-[12.5px] text-muted-foreground hover:bg-accent hover:text-foreground data-[state=open]:bg-accent data-[state=open]:text-foreground",
};

const DefaultTag = () => (
  <span className="shrink-0 rounded bg-secondary px-1 text-[10px] text-muted-foreground">Default</span>
);

const DOT: Record<AgentStatusTone, string> = {
  ok: "bg-status-success",
  warn: "bg-status-waiting",
  muted: "bg-muted-foreground/50",
};

/** Picks an agent from the ones in use, by name once there are many. */
export function ProviderPicker({
  providers,
  value,
  onChange,
  unsetLabel,
  defaultId,
  renderExtra,
  look = "field",
  manage = true,
  align = "start",
  side = "bottom",
  label = "Agent",
  disabled,
  className,
}: ProviderPickerProps) {
  const [query, setQuery] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const picked = providers.find((p) => p.id === value);
  const shown = useMemo(() => matchProviders(providers, query), [providers, query]);
  const typed = query.trim().toLowerCase();
  const showUnset = unsetLabel !== undefined && unsetLabel.toLowerCase().includes(typed);

  return (
    <DropdownMenu onOpenChange={(open) => !open && setQuery("")}>
      <DropdownMenuTrigger
        aria-label={label}
        disabled={disabled || (providers.length === 0 && unsetLabel === undefined)}
        className={cn(
          "inline-flex min-w-0 max-w-full cursor-pointer items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 disabled:pointer-events-none disabled:opacity-50",
          LOOKS[look],
          className
        )}
      >
        {value ? (
          <AgentIcon agent={value} className="size-3.5 shrink-0" />
        ) : (
          <Bot className="size-3.5 shrink-0 text-muted-foreground" />
        )}
        <span className="truncate">{picked?.name ?? (value ? providerLabel(value) : (unsetLabel ?? "No agent"))}</span>
        {picked?.status.tone === "warn" ? (
          <span className={cn("size-1.5 shrink-0 rounded-full", DOT.warn)} title={picked.status.label} />
        ) : null}
        {look === "field" && value && value === defaultId ? <DefaultTag /> : null}
        <ChevronDown className="ml-auto size-3 shrink-0 opacity-70" />
      </DropdownMenuTrigger>

      <DropdownMenuContent align={align} side={side} className="w-64">
        {providers.length >= SEARCH_FROM ? (
          <div className="relative -mx-1 -mt-1 mb-1 border-b border-border/60 p-1.5">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                // The menu's own keys keep working; the rest is typing.
                if (e.key === "Escape" || e.key === "Tab") return;
                e.stopPropagation();
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  listRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  listRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.click();
                }
              }}
              placeholder="Search agents…"
              aria-label="Search agents"
              className="h-7 w-full rounded-md bg-transparent pl-7 pr-2 text-[12.5px] placeholder:text-muted-foreground focus-visible:outline-none"
            />
          </div>
        ) : null}

        <div ref={listRef} className="max-h-72 overflow-y-auto">
          {showUnset ? (
            <DropdownMenuItem onSelect={() => onChange("")} className="gap-2">
              <Bot className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate">{unsetLabel}</span>
              {!value ? <Check className="size-3.5 shrink-0 text-primary" /> : null}
            </DropdownMenuItem>
          ) : null}
          {shown.map((p) => (
            <DropdownMenuItem key={p.id} onSelect={() => onChange(p.id)} className="gap-2">
              <AgentIcon agent={p.id} className="size-4 shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5">
                  <span className="truncate">{p.name}</span>
                  {p.id === defaultId ? <DefaultTag /> : null}
                </span>
                <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", DOT[p.status.tone])} />
                  <span className="truncate">{p.status.label}</span>
                </span>
              </span>
              {renderExtra ? <span className="shrink-0">{renderExtra(p)}</span> : null}
              {p.id === value ? <Check className="size-3.5 shrink-0 text-primary" /> : null}
            </DropdownMenuItem>
          ))}
          {shown.length === 0 && !showUnset ? (
            <p className="px-2 py-3 text-center text-[12px] text-muted-foreground">
              {providers.length === 0 ? "No agents installed" : "No matching agents"}
            </p>
          ) : null}
        </div>

        {manage ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => openSettings("agent")} className="gap-2 text-muted-foreground">
              <Settings2 className="size-3.5 shrink-0" />
              Manage providers…
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
