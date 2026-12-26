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

export function ProvidersSection() {
  const [filter, setFilter] = useState<FilterKind>("all");

  const visible =
    filter === "all"
      ? ALL_PROVIDERS
      : ALL_PROVIDERS.filter((provider) => provider.mode === filter);

  return (
    <section id="providers" className="border-t border-white/6 py-20">
      <div className="mx-auto max-w-6xl px-5">
        <SectionHeading
          kicker={`${PROVIDER_COUNT} coding agents`}
          title="One workspace for every agent CLI"
          body={`Use ${CHAT_PROVIDER_COUNT} providers in native dual-mode chat and terminal via deep adapters, ACP, and RPC, plus ${TERMINAL_PROVIDER_COUNT} terminal-native CLIs, with one-click installs, live usage meters, skills, and MCP servers.`}
        />

        <div
          role="tablist"
          aria-label="Filter supported coding agents"
          className="mt-8 flex flex-wrap items-center justify-center gap-2"
        >
          {FILTERS.map((item) => {
            const active = filter === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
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

        <div className="mt-8 grid gap-2.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
          {visible.map((provider) => (
            <a
              key={provider.id}
              href={provider.homepage}
              target="_blank"
              rel="noreferrer"
              className="group flex items-start gap-3 rounded-xl border border-white/8 bg-card/55 px-3.5 py-3 transition-colors hover:border-white/18 hover:bg-card/85"
            >
              <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg border border-white/8 bg-background/80">
                <ProviderMark provider={provider} size={16} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-2">
                  <span className="truncate text-[13.5px] font-medium text-foreground group-hover:text-white">
                    {provider.name}
                  </span>
                  <span
                    className={`shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[9.5px] ${
                      provider.mode === "chat"
                        ? "bg-emerald-500/12 text-emerald-300/90"
                        : "bg-white/6 text-muted-foreground"
                    }`}
                  >
                    {provider.mode === "chat" ? "Chat" : "CLI"}
                  </span>
                </span>
                <span className="mt-1 block line-clamp-2 text-[11.5px] leading-relaxed text-muted-foreground">
                  {provider.summary}
                </span>
              </span>
            </a>
          ))}
        </div>

        <p className="mt-6 text-center text-[12.5px] text-muted-foreground">
          Switch providers mid-thread with context handoff, remember each agent&apos;s last mode, model, and effort, or run plain zsh/bash shells alongside them.
        </p>
      </div>
    </section>
  );
}
