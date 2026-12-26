/** Realistic mock of Qterm 2.5 Live Orchestrator Mission Control canvas with message sparks. */
export function MockOrchestratorScene() {
  return (
    <div className="grid min-w-0 flex-1 grid-cols-1 bg-background md:grid-cols-[1fr_210px]">
      <div className="relative overflow-hidden p-5">
        <div className="mb-4 flex items-center justify-between text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-2 font-medium text-foreground/90">
            <span className="size-2 rounded-full bg-emerald-400" />
            Orchestrator: Ship API v2
          </span>
          <div className="flex items-center gap-1.5 font-mono text-[10px]">
            <span className="rounded border border-white/10 bg-white/5 px-2 py-0.5">Tidy</span>
            <span className="rounded border border-white/10 bg-white/5 px-2 py-0.5">Fit</span>
          </div>
        </div>

        <div className="relative mx-auto h-[265px] max-w-[440px]">
          <svg
            viewBox="0 0 440 265"
            className="pointer-events-none absolute inset-0 size-full"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M 220 68 C 220 120, 110 112, 110 165"
              stroke="rgba(255,255,255,0.16)"
              strokeWidth="1.5"
            />
            <path
              d="M 220 68 C 220 120, 330 112, 330 165"
              stroke="rgba(255,255,255,0.16)"
              strokeWidth="1.5"
            />
            <path
              d="M 168 196 C 210 218, 232 218, 272 196"
              stroke="rgba(125,211,252,0.55)"
              strokeWidth="1.75"
              strokeDasharray="4 4"
              className="mock-spark-edge"
            />
            <circle cx="222" cy="212" r="4" fill="#38bdf8" className="mock-spark-dot" />
          </svg>

          <div className="absolute left-1/2 top-2 w-[156px] -translate-x-1/2 rounded-xl border border-white/14 bg-card/90 px-3 py-2.5 shadow-lg">
            <div className="flex items-center justify-between text-[10px] text-muted-foreground">
              <span className="font-mono uppercase tracking-wider text-amber-300/90">Lead</span>
              <span className="size-1.5 rounded-full bg-emerald-400" />
            </div>
            <p className="mt-1 text-[12px] font-medium text-foreground">Coordinator</p>
            <p className="mt-0.5 truncate text-[10.5px] text-muted-foreground">3 active · 6 messages</p>
          </div>

          <div className="absolute bottom-4 left-2 w-[158px] rounded-xl border border-sky-400/30 bg-card/90 px-3 py-2.5 shadow-lg">
            <div className="flex items-center justify-between text-[10px] text-muted-foreground">
              <span className="font-mono uppercase tracking-wider text-sky-300/90">Builder</span>
              <span className="size-1.5 rounded-full bg-sky-400" />
            </div>
            <p className="mt-1 text-[12px] font-medium text-foreground">api-middleware</p>
            <p className="mt-0.5 truncate text-[10.5px] text-muted-foreground">Running tests…</p>
          </div>

          <div className="absolute bottom-4 right-2 w-[158px] rounded-xl border border-white/14 bg-card/90 px-3 py-2.5 shadow-lg">
            <div className="flex items-center justify-between text-[10px] text-muted-foreground">
              <span className="font-mono uppercase tracking-wider text-emerald-300/90">Reviewer</span>
              <span className="size-1.5 rounded-full bg-emerald-400" />
            </div>
            <p className="mt-1 text-[12px] font-medium text-foreground">security-audit</p>
            <p className="mt-0.5 truncate text-[10.5px] text-muted-foreground">Checking token flow</p>
          </div>
        </div>
      </div>

      <div className="hidden flex-col border-l border-white/6 bg-sidebar/50 p-3 text-[11px] md:flex">
        <div className="pb-2 text-[10px] font-medium uppercase tracking-wider text-muted-foreground/70">
          Coordination
        </div>
        <div className="space-y-2.5">
          <div className="rounded-lg border border-white/8 bg-background/60 p-2">
            <div className="text-[10px] text-sky-300">Builder → Reviewer</div>
            <p className="mt-0.5 leading-snug text-foreground/85">
              Token rotation middleware is passing. Ready for edge-case review.
            </p>
          </div>
          <div className="rounded-lg border border-white/8 bg-background/60 p-2">
            <div className="text-[10px] text-emerald-300">Reviewer → Lead</div>
            <p className="mt-0.5 leading-snug text-foreground/85">
              Verified replay protection. One minor fix requested on retry TTL.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
