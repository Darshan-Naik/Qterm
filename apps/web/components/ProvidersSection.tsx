"use client";

import { useState } from "react";
import {
  ALL_PROVIDERS,
  CHAT_PROVIDER_COUNT,
  PROVIDER_COUNT,
  TERMINAL_PROVIDER_COUNT,
  type ProviderMode,
} from "@/lib/providers";
import { ProviderMark } from "./ProviderMark";
import { SectionHeading } from "./SectionHeading";

type FilterKind = "all" | ProviderMode;

const FILTERS: ReadonlyArray<{ id: FilterKind; label: string; count: number }> = [
  { id: "all", label: "All agents", count: PROVIDER_COUNT },
  { id: "chat", label: "Chat + Terminal", count: CHAT_PROVIDER_COUNT },
  { id: "terminal", label: "Terminal CLIs", count: TERMINAL_PROVIDER_COUNT },
];

/** How many show until the rest are asked for: a multiple of the grid at every width. */
const FIRST = 12;

export function ProvidersSection() {
  const [filter, setFilter] = useState<FilterKind>("all");
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);

  const needle = query.trim().toLowerCase();
  const visible = ALL_PROVIDERS.filter((provider) => {
    if (filter !== "all" && provider.mode !== filter) return false;
    if (!needle) return true;
    return (
      provider.name.toLowerCase().includes(needle) ||
      provider.summary.toLowerCase().includes(needle)
    );
  });
  const narrowed = filter !== "all" || needle !== "";

  return (
    <section id="providers" className="border-t border-white/6 py-20">
      <div className="mx-auto max-w-6xl px-5">
        <SectionHeading
          kicker={`${PROVIDER_COUNT} agents`}
          title="Bring the agents you already use"
          body={`${CHAT_PROVIDER_COUNT} with a chat view and a terminal, ${TERMINAL_PROVIDER_COUNT} more in a terminal. Each signs in and bills the way it already does. Qterm adds no markup.`}
        />

        <div className="mt-8 flex flex-col items-center justify-between gap-3 sm:flex-row">
          <div
            role="group"
            aria-label="Filter supported coding agents"
            className="flex flex-wrap items-center justify-center gap-2"
          >
            {FILTERS.map((item) => {
              const active = filter === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter(item.id)}
                  className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-3.5 py-1.5 text-[12.5px] font-medium transition-colors ${
                    active
                      ? "border-white/22 bg-white/10 text-foreground"
                      : "border-white/8 bg-white/[0.02] text-muted-foreground hover:border-white/16 hover:text-foreground"
                  }`}
                >
                  <span>{item.label}</span>
                  <span className="font-mono text-[11px] text-muted-foreground">{item.count}</span>
                </button>
              );
            })}
          </div>

          <label className="relative w-full sm:w-60">
            <span className="sr-only">Search supported agents</span>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${PROVIDER_COUNT} agents`}
              className="h-9 w-full rounded-full border border-white/10 bg-white/[0.03] px-3.5 text-[12.5px] text-foreground placeholder:text-muted-foreground/75 transition-colors focus:border-white/24 focus:bg-white/[0.05]"
            />
          </label>
        </div>

        {visible.length === 0 ? (
          <p className="mt-8 rounded-2xl border border-white/8 bg-card/40 px-5 py-8 text-center text-[13.5px] text-muted-foreground">
            No agent matches &ldquo;{query.trim()}&rdquo;. Any other CLI still runs in a Qterm terminal.
          </p>
        ) : (
          // Every agent is in the page, for search engines; the ones past the first are only hidden.
          <ul id="agent-list" className="mt-6 grid grid-cols-2 gap-2.5 md:grid-cols-3 lg:grid-cols-4">
            {visible.map((provider, index) => (
              <li key={provider.id} className={!narrowed && !showAll && index >= FIRST ? "hidden" : "min-w-0"}>
                <a
                  href={provider.homepage}
                  target="_blank"
                  rel="noreferrer"
                  className="group flex h-full items-center gap-3 rounded-xl border border-white/8 bg-card/55 px-3 py-3 transition-colors hover:border-white/18 hover:bg-card sm:items-start sm:px-3.5"
                >
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-white/8 bg-background/80 sm:mt-0.5">
                    <ProviderMark provider={provider} size={16} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-medium leading-snug text-foreground sm:truncate sm:text-[13.5px]">
                        {provider.name}
                      </span>
                      <span
                        className={`hidden shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[9.5px] sm:inline ${
                          provider.mode === "chat"
                            ? "bg-emerald-500/12 text-emerald-300"
                            : "bg-white/6 text-muted-foreground"
                        }`}
                      >
                        {provider.mode === "chat" ? "Chat" : "CLI"}
                      </span>
                    </span>
                    <span className="mt-1 hidden text-[11.5px] leading-relaxed text-muted-foreground sm:line-clamp-2">
                      {provider.summary}
                    </span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        )}

        {!narrowed && visible.length > FIRST ? (
          <div className="mt-6 flex justify-center">
            <button
              type="button"
              aria-expanded={showAll}
              aria-controls="agent-list"
              onClick={() => setShowAll((v) => !v)}
              className="cursor-pointer rounded-full border border-white/12 bg-white/[0.03] px-4 py-2 text-[13px] font-medium text-foreground transition-colors hover:border-white/22 hover:bg-white/[0.07]"
            >
              {showAll ? "Show fewer" : `Show all ${PROVIDER_COUNT} agents`}
            </button>
          </div>
        ) : null}
      </div>
    </section>
  );
}
