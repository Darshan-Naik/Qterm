"use client";

import { useState } from "react";
import { AgentStatusOrb } from "./AgentStatusOrb";
import { SectionHeading } from "./SectionHeading";

type ModeId = "teams" | "bots" | "schedules";

const MODES: ReadonlyArray<{
  id: ModeId;
  title: string;
  body: string;
}> = [
  {
    id: "teams",
    title: "Multi-agent orchestrators",
    body: "Hand a big task to a team tab. Watch specialized roles coordinate with live message sparks, drag to relay work, or dictate straight to any teammate.",
  },
  {
    id: "bots",
    title: "Standing desktop bots",
    body: "Give always-on teammates a custom soul, persistent memory, and optional floating bubbles. They run jobs in a space of their own, learn how you like things done, and ping you only when they need a decision.",
  },
  {
    id: "schedules",
    title: "Schedules",
    body: "Run recurring prompts on a schedule as first-class tabs under each project for nightly triage, dependency checks, or morning PR digests.",
  },
];

export function BotsTeamsSection() {
  const [active, setActive] = useState<ModeId>("teams");

  return (
    <section id="teams" className="border-t border-white/6 py-20">
      <div className="mx-auto max-w-6xl px-5">
        <SectionHeading
          kicker="Teams, bots, and schedules"
          title="Agents that collaborate and keep moving"
          body="Coordinate parallel agents on a live team canvas, keep standing bots on your desktop, or schedule recurring runs under any project using the subscriptions you already pay for."
        />

        <div className="mt-12 grid gap-6 lg:grid-cols-[340px_1fr] lg:items-stretch">
          <div role="tablist" aria-label="Agent collaboration modes" className="flex flex-col gap-2.5">
            {MODES.map((mode) => {
              const selected = active === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActive(mode.id)}
                  className={`cursor-pointer rounded-2xl border px-5 py-4 text-left transition-colors ${
                    selected
                      ? "border-white/20 bg-card text-foreground shadow-[0_14px_30px_-20px_rgba(0,0,0,0.8)]"
                      : "border-white/7 bg-card/35 text-muted-foreground hover:border-white/14 hover:bg-card/60"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[14.5px] font-medium tracking-tight text-foreground">
                      {mode.title}
                    </span>
                    <span
                      className={`size-1.5 rounded-full transition-opacity ${
                        selected ? "bg-emerald-400 opacity-100" : "bg-white/20 opacity-40"
                      }`}
                      aria-hidden="true"
                    />
                  </div>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
                    {mode.body}
                  </p>
                </button>
              );
            })}
          </div>

          <div
            aria-hidden="true"
            className="flex min-h-[340px] flex-col overflow-hidden rounded-2xl border border-white/10 bg-background shadow-[0_28px_70px_-28px_rgba(0,0,0,0.85)]"
          >
            <div className="flex h-10 items-center justify-between border-b border-white/8 bg-card/55 px-4 text-[11.5px] text-muted-foreground">
              <div className="flex items-center gap-2">
                <span className="size-2 rounded-full bg-white/15" />
                <span className="size-2 rounded-full bg-white/15" />
                <span className="size-2 rounded-full bg-white/15" />
                <span className="ml-2 font-mono text-[11px] text-foreground/85">
                  {active === "teams"
                    ? "Orchestrator: Checkout v2"
                    : active === "bots"
                      ? "Standing Bot: Scout"
                      : "Schedules: acme-web"}
                </span>
              </div>
              <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] text-emerald-300/90">
                {active === "teams"
                  ? "3 active"
                  : active === "bots"
                    ? "1 needs you"
                    : "3 schedules"}
              </span>
            </div>

            {active === "teams" ? (
              <div className="grid flex-1 grid-cols-1 md:grid-cols-[1fr_240px]">
                <div className="relative flex flex-col justify-between p-5">
                  <div className="space-y-3">
                    <div className="rounded-xl border border-white/10 bg-card/70 p-3.5">
                      <div className="flex items-center justify-between text-[11.5px]">
                        <span className="flex items-center gap-2 font-medium text-foreground">
                          <AgentStatusOrb state="thinking" />
                          Lead · Claude Code
                        </span>
                        <span className="font-mono text-[10px] text-muted-foreground">wt/checkout-v2</span>
                      </div>
                      <p className="mt-1.5 text-[12px] leading-relaxed text-muted-foreground">
                        Splitting EU promo tax fixes across two workers. Codex owns tax rules; Grok covers edge-case tests.
                      </p>
                    </div>

                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <div className="rounded-xl border border-sky-400/25 bg-sky-500/[0.06] p-3">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-medium text-foreground">API Worker · Codex</span>
                          <span className="font-mono text-[9.5px] text-sky-300">editing</span>
                        </div>
                        <p className="mt-1 font-mono text-[10.5px] text-muted-foreground">
                          src/checkout/tax.ts +18 -4
                        </p>
                      </div>
                      <div className="rounded-xl border border-emerald-400/25 bg-emerald-500/[0.06] p-3">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-medium text-foreground">Test Worker · Grok</span>
                          <span className="font-mono text-[9.5px] text-emerald-300">27 passing</span>
                        </div>
                        <p className="mt-1 font-mono text-[10.5px] text-muted-foreground">
                          promo-tax.test.ts verified
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between rounded-xl border border-white/8 bg-white/[0.03] px-3.5 py-2 text-[11.5px] text-muted-foreground">
                    <span>Relay to any teammate or press mic to dictate</span>
                    <span className="rounded bg-white/8 px-2 py-0.5 font-mono text-[10px] text-foreground/80">
                      Drag to relay
                    </span>
                  </div>
                </div>

                <div className="hidden flex-col justify-between border-l border-white/8 bg-card/30 p-4 md:flex">
                  <div>
                    <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground/80">
                      Live Relay Feed
                    </p>
                    <div className="mt-3 space-y-2.5 text-[11.5px]">
                      <div className="rounded-lg border border-white/8 bg-background/70 p-2.5">
                        <span className="font-mono text-[10px] text-sky-300">Lead → Codex</span>
                        <p className="mt-1 text-muted-foreground">Apply promo discount after regional VAT.</p>
                      </div>
                      <div className="rounded-lg border border-white/8 bg-background/70 p-2.5">
                        <span className="font-mono text-[10px] text-emerald-300">Grok → Lead</span>
                        <p className="mt-1 text-muted-foreground">DE, FR, and NL tax cases passing.</p>
                      </div>
                    </div>
                  </div>
                  <div className="rounded-lg border border-white/8 bg-background/70 px-2.5 py-2 text-[10.5px] text-muted-foreground">
                    Project remembers excluded roles per team.
                  </div>
                </div>
              </div>
            ) : null}

            {active === "bots" ? (
              <div className="grid flex-1 grid-cols-1 md:grid-cols-[220px_1fr]">
                <div className="border-b border-white/8 bg-card/30 p-4 md:border-b-0 md:border-r">
                  <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground/80">
                    Queue
                  </p>
                  <div className="mt-3 space-y-2 text-[12px]">
                    <div className="rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-2">
                      <div className="flex items-center justify-between text-foreground">
                        <span className="font-medium">PR #418 review</span>
                        <span className="font-mono text-[9.5px] text-amber-300">Needs you</span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">Approve merge on green</p>
                    </div>
                    <div className="rounded-lg border border-white/8 bg-background/60 px-3 py-2">
                      <div className="flex items-center justify-between text-foreground/85">
                        <span>Flaky auth spec</span>
                        <span className="font-mono text-[9.5px] text-sky-300">Running</span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">Bisecting last 5 commits</p>
                    </div>
                    <div className="rounded-lg border border-white/6 bg-background/40 px-3 py-2">
                      <div className="flex items-center justify-between text-muted-foreground">
                        <span>Release notes</span>
                        <span className="font-mono text-[9.5px] text-emerald-300">Done</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col justify-between p-5">
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 text-[12px] text-foreground">
                      <AgentStatusOrb state="action_required" />
                      <span className="font-medium">Scout</span>
                      <span className="font-mono text-[10px] text-muted-foreground">
                        memory.md · floating bubble on
                      </span>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-card/70 p-4 text-[12.5px] leading-relaxed text-muted-foreground">
                      All 14 checks on <span className="font-mono text-foreground">PR #418</span> passed and two review threads were resolved with tests. Ready to squash and merge into <span className="font-mono text-foreground">main</span>?
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <span className="rounded-lg border border-amber-400/35 bg-amber-400/15 px-3 py-1.5 text-[11.5px] font-medium text-amber-200">
                        1 · Merge now
                      </span>
                      <span className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[11.5px] text-foreground/85">
                        2 · Open diff first
                      </span>
                      <span className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[11.5px] text-muted-foreground">
                        3 · Reply with feedback
                      </span>
                    </div>
                  </div>
                  <p className="mt-4 text-[11.5px] text-muted-foreground">
                    Standing bots keep memory across sessions and can stay tucked into a quiet floating desktop bubble.
                  </p>
                </div>
              </div>
            ) : null}

            {active === "schedules" ? (
              <div className="flex flex-1 flex-col justify-between p-5">
                <div className="space-y-2.5">
                  {[
                    {
                      name: "Morning PR & CI digest",
                      schedule: "Weekdays · 09:00",
                      agent: "Claude Code",
                      status: "Ran 18m ago · 2 PRs ready",
                      tone: "text-emerald-300",
                    },
                    {
                      name: "Dependency security audit",
                      schedule: "Mon · 08:00",
                      agent: "Codex",
                      status: "No critical advisories",
                      tone: "text-muted-foreground",
                    },
                    {
                      name: "Nightly test flake triage",
                      schedule: "Daily · 02:00",
                      agent: "OpenCode",
                      status: "Opened draft fix in wt/flake-19",
                      tone: "text-sky-300",
                    },
                  ].map((item) => (
                    <div
                      key={item.name}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/8 bg-card/65 px-4 py-3"
                    >
                      <div>
                        <div className="flex items-center gap-2 text-[13px] font-medium text-foreground">
                          <span>{item.name}</span>
                          <span className="rounded bg-white/6 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                            {item.agent}
                          </span>
                        </div>
                        <p className={`mt-1 text-[11.5px] ${item.tone}`}>{item.status}</p>
                      </div>
                      <span className="rounded-full border border-white/10 bg-background/70 px-2.5 py-1 font-mono text-[10.5px] text-muted-foreground">
                        {item.schedule}
                      </span>
                    </div>
                  ))}
                </div>
                <p className="mt-4 text-[11.5px] text-muted-foreground">
                  Every schedule lives right under its project in the sidebar, opens as a workspace tab, and keeps its full run history.
                </p>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
