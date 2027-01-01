/** A team at work: the lead, two members, and a message between them. */
export function MockOrchestratorScene() {
  return (
    <div className="flex min-h-0 min-w-0 flex-1 items-center justify-center overflow-hidden p-3">
      <div className="relative h-[265px] w-full max-w-[440px]">
        <svg viewBox="0 0 440 265" preserveAspectRatio="none" className="absolute inset-0 size-full" fill="none" aria-hidden="true">
          <path d="M 220 68 C 220 120, 100 112, 100 165" stroke="rgba(255,255,255,0.16)" strokeWidth="1.5" />
          <path d="M 220 68 C 220 120, 340 112, 340 165" stroke="rgba(255,255,255,0.16)" strokeWidth="1.5" />
          <path
            d="M 150 215 C 200 250, 240 250, 290 215"
            stroke="rgba(125,211,252,0.6)"
            strokeWidth="1.75"
            strokeDasharray="4 4"
            className="mock-spark-edge"
          />
        </svg>
        <div className="absolute left-1/2 top-0 w-[156px] -translate-x-1/2 rounded-xl border border-white/14 bg-card px-3 py-2.5">
          <p className="font-mono text-[10px] uppercase tracking-wider text-amber-300">Lead</p>
          <p className="mt-1 text-[12px] font-medium text-foreground">Ship API v2</p>
          <p className="mt-0.5 truncate text-[10.5px] text-muted-foreground">2 members working</p>
        </div>
        <div className="absolute bottom-6 left-0 w-[46%] max-w-[158px] rounded-xl border border-sky-400/30 bg-card px-3 py-2.5">
          <p className="font-mono text-[10px] uppercase tracking-wider text-sky-300">Builder</p>
          <p className="mt-1 truncate text-[12px] font-medium text-foreground">Codex</p>
          <p className="mt-0.5 truncate text-[10.5px] text-muted-foreground">Running tests…</p>
        </div>
        <div className="absolute bottom-6 right-0 w-[46%] max-w-[158px] rounded-xl border border-emerald-400/30 bg-card px-3 py-2.5">
          <p className="font-mono text-[10px] uppercase tracking-wider text-emerald-300">Reviewer</p>
          <p className="mt-1 truncate text-[12px] font-medium text-foreground">Claude Code</p>
          <p className="mt-0.5 truncate text-[10.5px] text-muted-foreground">Reading the diff</p>
        </div>
      </div>
    </div>
  );
}
