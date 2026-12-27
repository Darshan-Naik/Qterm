import { SectionHeading } from "./SectionHeading";

export function AgentFirstSection() {
  return (
    <section id="workspace" className="border-t border-white/6 py-20">
      <div className="mx-auto max-w-6xl px-5">
        <SectionHeading
          kicker="Agent-first, end to end"
          title="Built for how you and your agents actually work"
          body="Scriptable from the terminal, infinitely splittable, and reachable from anywhere on your Mac with a single shortcut."
        />

        <div className="mt-12 grid gap-5 lg:grid-cols-3">
          {/* Card 1: Scriptable CLI & MCP */}
          <article className="flex flex-col justify-between rounded-2xl border border-white/8 bg-card/60 p-5">
            <div>
              <div className="rounded-xl border border-white/8 bg-background/85 p-3.5 font-mono text-[11px] leading-relaxed">
                <div className="text-muted-foreground">
                  <span className="text-emerald-400">$</span> q-term create --agent codex
                </div>
                <div className="mt-1 text-foreground/80">
                  started session api-tests (wt/auth)
                </div>
                <div className="mt-2 text-muted-foreground">
                  <span className="text-emerald-400">$</span> q-term split --right
                </div>
                <div className="mt-1 text-sky-300/90">
                  opened localhost:3000 beside chat
                </div>
              </div>
              <h3 className="mt-5 text-[16px] font-medium tracking-tight text-foreground">
                Controllable by you and your agents
              </h3>
              <p className="mt-2 text-[13.5px] leading-relaxed text-muted-foreground">
                Use the built-in <code className="font-mono text-[12px] text-foreground/85">q-term</code> CLI and local MCP server so agents and scripts can create sessions, split panes, open browser views, and notify you directly.
              </p>
            </div>
          </article>

          {/* Card 2: Split anything & undock */}
          <article className="flex flex-col justify-between rounded-2xl border border-white/8 bg-card/60 p-5">
            <div>
              <div className="grid h-[118px] grid-cols-[1.15fr_1fr] gap-2 rounded-xl border border-white/8 bg-background/85 p-2.5">
                <div className="flex flex-col justify-between rounded-lg border border-white/8 bg-white/[0.03] p-2">
                  <span className="font-mono text-[9.5px] text-muted-foreground">Chat · Claude Code</span>
                  <div className="space-y-1">
                    <div className="h-1.5 w-20 rounded-full bg-white/15" />
                    <div className="h-1.5 w-14 rounded-full bg-emerald-400/40" />
                  </div>
                </div>
                <div className="flex flex-col gap-2">
                  <div className="flex-1 rounded-lg border border-sky-400/25 bg-sky-500/[0.06] p-2 font-mono text-[9px] text-sky-300">
                    Browser · :3000
                  </div>
                  <div className="flex-1 rounded-lg border border-white/8 bg-white/[0.03] p-2 font-mono text-[9px] text-muted-foreground">
                    Diff · +24 -6
                  </div>
                </div>
              </div>
              <h3 className="mt-5 text-[16px] font-medium tracking-tight text-foreground">
                Split anything, undock anywhere
              </h3>
              <p className="mt-2 text-[13.5px] leading-relaxed text-muted-foreground">
                Shape panes to the task: chat beside a live browser, diffs beside tests, a split bottom terminal drawer, or undocked sessions in their own Mac windows.
              </p>
            </div>
          </article>

          {/* Card 3: Jump anywhere */}
          <article className="flex flex-col justify-between rounded-2xl border border-white/8 bg-card/60 p-5">
            <div>
              <div className="rounded-xl border border-white/10 bg-background/85 p-3">
                <div className="flex items-center justify-between border-b border-white/8 pb-2 font-mono text-[10.5px] text-foreground/85">
                  <span>checkout</span>
                  <span className="rounded bg-white/8 px-1.5 py-0.5 text-[9.5px] text-muted-foreground">
                    ⌘⇧P
                  </span>
                </div>
                <div className="mt-2 space-y-1.5 text-[11px]">
                  <div className="flex items-center justify-between rounded-md bg-white/[0.06] px-2 py-1 text-foreground">
                    <span>wt/checkout-v2</span>
                    <span className="font-mono text-[9.5px] text-emerald-300">session</span>
                  </div>
                  <div className="flex items-center justify-between px-2 py-0.5 text-muted-foreground">
                    <span>pnpm test:checkout</span>
                    <span className="font-mono text-[9.5px]">script</span>
                  </div>
                  <div className="flex items-center justify-between px-2 py-0.5 text-muted-foreground">
                    <span>src/checkout/tax.ts</span>
                    <span className="font-mono text-[9.5px]">file</span>
                  </div>
                </div>
              </div>
              <h3 className="mt-5 text-[16px] font-medium tracking-tight text-foreground">
                Jump anywhere from the keyboard
              </h3>
              <p className="mt-2 text-[13.5px] leading-relaxed text-muted-foreground">
                Jump across projects, worktrees, files, scripts, and settings with <code className="font-mono text-[12px] text-foreground/85">⌘⇧P</code>, search every surface with <code className="font-mono text-[12px] text-foreground/85">⌘F</code>, and remap any global hotkey.
              </p>
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}
