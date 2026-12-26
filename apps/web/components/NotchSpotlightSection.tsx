"use client";

import { useState } from "react";
import { AgentStatusOrb } from "./AgentStatusOrb";

export function NotchSpotlightSection() {
  const [expanded, setExpanded] = useState(true);

  return (
    <section id="notch" className="border-t border-white/6 py-20">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 lg:grid-cols-[1fr_1.15fr] lg:items-center">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
            MacBook notch &amp; Quick Entry
          </p>
          <h2 className="mt-2 text-[28px] font-semibold tracking-tight sm:text-[36px]">
            Reply to any agent without switching windows
          </h2>
          <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
            Your MacBook notch becomes a calm live status bar for every running session. Keep coding, reviewing in your browser, or reading docs while Qterm tells you the second an agent finishes or needs approval.
          </p>

          <ul className="mt-6 space-y-3 text-[13.5px] leading-relaxed text-muted-foreground">
            <li className="flex items-start gap-2.5">
              <span className="mt-2 size-1.5 shrink-0 rounded-full bg-emerald-400/80" />
              <span>
                <strong className="font-medium text-foreground">Live notch activity:</strong> See working, completed, and waiting sessions at a glance from any desktop space.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="mt-2 size-1.5 shrink-0 rounded-full bg-sky-400/80" />
              <span>
                <strong className="font-medium text-foreground">Full inline reply box:</strong> Type slash commands, attach skills, pick MCP servers, and mention <code className="font-mono text-[12px] text-foreground/85">@files</code> straight from the notch.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="mt-2 size-1.5 shrink-0 rounded-full bg-amber-300/80" />
              <span>
                <strong className="font-medium text-foreground">Quick Entry anywhere:</strong> Hit a customizable global shortcut from any Mac app to send a prompt and optional screenshot directly into a project.
              </span>
            </li>
          </ul>
        </div>

        <div className="overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-b from-white/[0.04] to-card/40 shadow-[0_28px_70px_-28px_rgba(0,0,0,0.85)]">
          {/* Simulated macOS Menu Bar with Notch */}
          <div className="relative flex h-9 items-center justify-between border-b border-white/8 bg-black/55 px-4 text-[11px] text-muted-foreground">
            <div className="flex items-center gap-3">
              <span className="font-medium text-foreground/85">Qterm</span>
              <span className="hidden sm:inline">File</span>
              <span className="hidden sm:inline">Session</span>
            </div>
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="cursor-pointer rounded-full border border-white/12 bg-white/[0.06] px-2.5 py-0.5 font-mono text-[10px] text-foreground/90 transition-colors hover:border-white/24 hover:bg-white/10"
            >
              {expanded ? "Collapse notch" : "Expand notch"}
            </button>
          </div>

          <div className="relative flex min-h-[270px] flex-col items-center px-5 pb-7 pt-0">
            <div
              className={`w-full transition-all duration-300 ${
                expanded ? "max-w-[440px]" : "max-w-[260px]"
              } rounded-b-3xl border-x border-b border-white/14 bg-black/95 px-4 pb-4 pt-3 shadow-[0_24px_50px_-14px_rgba(0,0,0,0.95)]`}
            >
              <div className="flex items-center justify-between gap-2 text-[11.5px]">
                <span className="flex items-center gap-2 font-medium text-foreground">
                  <AgentStatusOrb state={expanded ? "action_required" : "thinking"} />
                  acme / api-auth
                </span>
                <span className="font-mono text-[10px] text-amber-300/95">
                  {expanded ? "Needs approval" : "2 working · 1 ready"}
                </span>
              </div>

              {expanded ? (
                <div className="mt-3 space-y-3">
                  <div className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-[12px] leading-relaxed text-muted-foreground">
                    Finished OAuth callback rotation in <span className="font-mono text-foreground">auth/tokens.ts</span>. Run full integration suite?
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                    <span className="rounded-md border border-sky-400/25 bg-sky-400/12 px-2 py-0.5 text-sky-300">
                      /test-auth
                    </span>
                    <span className="rounded-md border border-white/10 bg-white/[0.05] px-2 py-0.5 text-foreground/85">
                      @tokens.ts
                    </span>
                    <span className="rounded-md border border-emerald-400/25 bg-emerald-400/10 px-2 py-0.5 text-emerald-300">
                      mcp:github
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 rounded-xl border border-white/12 bg-white/[0.05] px-3 py-2 text-[12px]">
                    <span className="truncate text-foreground/85">
                      Run it and open the diff when green
                    </span>
                    <span className="shrink-0 rounded-md bg-foreground px-2 py-0.5 text-[10.5px] font-medium text-background">
                      Send
                    </span>
                  </div>
                </div>
              ) : (
                <p className="mt-2 text-center font-mono text-[10px] text-muted-foreground">
                  Hover or click to reply inline
                </p>
              )}
            </div>

            <div className="mt-auto pt-6 text-center text-[11.5px] text-muted-foreground">
              Works across full-screen apps, browsers, and every macOS space.
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
