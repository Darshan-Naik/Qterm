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

const BYOS_LOGINS: ReadonlyArray<{ name: string; command: string }> = [
  { name: "Claude Code", command: "claude auth login" },
  { name: "Codex", command: "codex login" },
  { name: "OpenCode", command: "opencode auth login" },
  { name: "Kiro", command: "kiro-cli login" },
  { name: "Antigravity", command: "Google sign-in" },
  { name: "GitHub Copilot", command: "GitHub sign-in" },
];

export function ProvidersSection() {
  const [filter, setFilter] = useState<FilterKind>("all");
  const [query, setQuery] = useState("");

  const needle = query.trim().toLowerCase();
  const visible = ALL_PROVIDERS.filter((provider) => {
    if (filter !== "all" && provider.mode !== filter) return false;
    if (!needle) return true;
    return (
      provider.name.toLowerCase().includes(needle) ||
      provider.summary.toLowerCase().includes(needle)
    );
  });

  return (
    <section id="providers" className="border-t border-white/6 py-20">
      <div className="mx-auto max-w-6xl px-5">
        <SectionHeading
          kicker={`Bring your own subscriptions · ${PROVIDER_COUNT} agents`}
          title="Every coding agent you already pay for, zero markup"
          body={`Connect your existing logins and API keys across ${CHAT_PROVIDER_COUNT} full chat and terminal providers plus ${TERMINAL_PROVIDER_COUNT} terminal-native CLIs, with one-click installs, live usage meters, skills, and MCP servers.`}
        />

        <div className="mx-auto mt-8 flex max-w-4xl flex-wrap items-center justify-center gap-2 rounded-2xl border border-white/8 bg-card/40 px-4 py-3.5">
          {BYOS_LOGINS.map((item) => (
            <span
              key={item.name}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/8 bg-background/75 px-2.5 py-1 text-[11.5px]"
            >
              <span className="font-medium text-foreground/90">{item.name}</span>
              <span className="font-mono text-[10.5px] text-muted-foreground">{item.command}</span>
            </span>
          ))}
        </div>

        <div className="mt-8 flex flex-col items-center justify-between gap-3 sm:flex-row">
          <div
            role="tablist"
            aria-label="Filter supported coding agents"
            className="flex flex-wrap items-center justify-center gap-2"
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

          <label className="relative w-full sm:w-60">
            <span className="sr-only">Search supported agents</span>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search 42 agents..."
              className="h-9 w-full rounded-full border border-white/10 bg-white/[0.03] px-3.5 text-[12.5px] text-foreground placeholder:text-muted-foreground/75 outline-none transition-colors focus:border-white/24 focus:bg-white/[0.05]"
            />
          </label>
        </div>

        {visible.length === 0 ? (
          <p className="mt-8 rounded-2xl border border-white/8 bg-card/40 px-5 py-8 text-center text-[13.5px] text-muted-foreground">
            No matching agent found for &ldquo;{query.trim()}&rdquo;. You can also run any CLI directly in Qterm&apos;s terminal or add a new provider in one table entry on GitHub.
          </p>
        ) : (
          <div className="mt-6 grid gap-2.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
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
        )}

        <p className="mt-6 text-center text-[12.5px] text-muted-foreground">
          Switch providers mid-thread with context handoff, remember each agent&apos;s last mode, model, and effort, or run plain zsh/bash shells alongside them.
        </p>
      </div>
    </section>
  );
}
