import { AgentStatusOrb } from "./AgentStatusOrb";

export type FeatureVisualKind =
  | "projects"
  | "chat"
  | "orchestrators"
  | "review"
  | "browser"
  | "notch"
  | "usage"
  | "automations"
  | "windows";

export function FeatureVisual({ kind }: { kind: FeatureVisualKind }) {
  if (kind === "projects") {
    return (
      <div className="flex h-[96px] flex-col justify-center gap-1 rounded-xl border border-white/8 bg-background/70 px-3 py-2">
        <div className="flex items-center gap-2 text-[11px] text-foreground/85">
          <span className="size-1.5 rounded-full bg-sky-400/80" />
          acme
          <span className="ml-auto font-mono text-[10px] text-muted-foreground/70">main</span>
        </div>
        <div className="ml-3 flex items-center gap-2 text-[11px] text-muted-foreground">
          <span className="size-1.5 rounded-full bg-emerald-400/80" />
          wt-auth
          <span className="ml-auto font-mono text-[9.5px] text-muted-foreground/60">worktree</span>
        </div>
        <div className="ml-3 flex items-center gap-2 rounded-md bg-white/5 px-1.5 py-0.5 text-[11px] text-foreground/85">
          <AgentStatusOrb state="thinking" />
          api-auth
          <span className="ml-auto text-[9.5px] text-muted-foreground/60">pinned</span>
        </div>
      </div>
    );
  }

  if (kind === "chat") {
    return (
      <div className="flex h-[96px] overflow-hidden rounded-xl border border-white/8 bg-background/70">
        <div className="flex flex-1 flex-col justify-between px-3 py-2">
          <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
            <span>Steer</span>
            <span className="rounded bg-white/6 px-1 py-px font-mono text-[9px] text-foreground/70">
              Claude → Codex
            </span>
          </div>
          <div className="space-y-1.5">
            <div className="h-1.5 w-20 rounded-full bg-white/14" />
            <div className="h-1.5 w-14 rounded-full bg-emerald-400/35" />
          </div>
        </div>
        <div className="feature-split-rule w-px bg-white/30" />
        <div className="flex w-[42%] flex-col justify-between px-2.5 py-2">
          <div className="font-mono text-[9.5px] text-muted-foreground">/btw side</div>
          <div className="space-y-1">
            <div className="h-1.5 w-12 rounded-full bg-sky-400/30" />
            <div className="h-1.5 w-9 rounded-full bg-white/10" />
          </div>
        </div>
      </div>
    );
  }

  if (kind === "orchestrators") {
    return (
      <div className="relative flex h-[96px] items-center justify-center rounded-xl border border-white/8 bg-background/70 px-3">
        <svg viewBox="0 0 220 84" className="h-full w-full" fill="none" aria-hidden="true">
          <path d="M 110 24 C 110 44, 58 40, 58 58" stroke="rgba(255,255,255,0.18)" strokeWidth="1.2" />
          <path d="M 110 24 C 110 44, 162 40, 162 58" stroke="rgba(255,255,255,0.18)" strokeWidth="1.2" />
          <path
            d="M 80 65 C 102 74, 118 74, 140 65"
            stroke="rgba(56,189,248,0.6)"
            strokeWidth="1.4"
            strokeDasharray="3 3"
          />
          <circle cx="110" cy="70" r="3" fill="#38bdf8" />
          <rect x="78" y="8" width="64" height="18" rx="6" fill="rgba(255,255,255,0.07)" stroke="rgba(255,255,255,0.16)" />
          <rect x="24" y="56" width="60" height="18" rx="6" fill="rgba(56,189,248,0.12)" stroke="rgba(56,189,248,0.35)" />
          <rect x="136" y="56" width="60" height="18" rx="6" fill="rgba(52,211,153,0.1)" stroke="rgba(52,211,153,0.3)" />
        </svg>
      </div>
    );
  }

  if (kind === "review") {
    return (
      <div className="flex h-[96px] flex-col justify-center gap-1.5 rounded-xl border border-white/8 bg-background/70 px-3 py-2 font-mono text-[10px]">
        <div className="flex items-center gap-2 rounded bg-rose-500/10 px-2 py-0.5 text-rose-200/80">
          <span>-</span>
          <span className="truncate">const ttl = 86400;</span>
        </div>
        <div className="flex items-center gap-2 rounded bg-emerald-500/12 px-2 py-0.5 text-emerald-200/90">
          <span>+</span>
          <span className="truncate">const ttl = 43200;</span>
        </div>
        <div className="flex items-center justify-between px-1 font-sans text-[10px] text-amber-300/90">
          <span>Note · line 20</span>
          <span className="text-muted-foreground">Blame · History · PRs</span>
        </div>
      </div>
    );
  }

  if (kind === "browser") {
    return (
      <div className="flex h-[96px] flex-col overflow-hidden rounded-xl border border-white/8 bg-background/70">
        <div className="flex items-center gap-1.5 border-b border-white/6 px-2.5 py-1 font-mono text-[9.5px] text-muted-foreground">
          <span className="size-1.5 rounded-full bg-emerald-400/80" />
          localhost:3000
          <span className="ml-auto rounded bg-sky-400/15 px-1 text-[9px] text-sky-300">Annotate</span>
        </div>
        <div className="flex flex-1 items-center justify-between gap-2 px-3">
          <div className="space-y-1.5">
            <div className="h-1.5 w-16 rounded-full bg-white/14" />
            <div className="h-4 w-20 rounded border border-sky-400/50 bg-sky-400/12" />
          </div>
          <div className="rounded border border-white/8 bg-white/[0.04] px-2 py-1 font-mono text-[9px] text-emerald-300">
            200 · 14ms
          </div>
        </div>
      </div>
    );
  }

  if (kind === "notch") {
    return (
      <div className="flex h-[96px] flex-col items-center justify-start overflow-hidden rounded-xl border border-white/8 bg-background/70 px-3 pt-0">
        <div className="flex w-[86%] flex-col gap-1.5 rounded-b-2xl border-x border-b border-white/12 bg-black/85 px-3 pb-2.5 pt-2 shadow-[0_10px_24px_-12px_rgba(0,0,0,0.9)]">
          <div className="flex items-center justify-between text-[10px]">
            <span className="flex items-center gap-1.5 text-foreground/90">
              <AgentStatusOrb state="thinking" />
              api-auth
            </span>
            <span className="font-mono text-[9px] text-emerald-300/90">Reply</span>
          </div>
          <div className="flex items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.04] px-2 py-1 font-mono text-[9px] text-muted-foreground">
            <span className="text-sky-300">/deploy</span>
            <span className="text-foreground/70">@routes.ts</span>
          </div>
        </div>
      </div>
    );
  }

  if (kind === "usage") {
    return (
      <div className="flex h-[96px] flex-col justify-between rounded-xl border border-white/8 bg-background/70 px-3 py-2.5">
        <div className="flex items-center justify-between text-[10px]">
          <span className="font-medium text-foreground/85">Live usage</span>
          <span className="font-mono text-[9.5px] text-emerald-300/90">38% window</span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
          <div className="h-full w-[38%] rounded-full bg-emerald-400/75" />
        </div>
        <div className="flex flex-wrap items-center gap-1 font-mono text-[9px]">
          <span className="rounded bg-white/7 px-1.5 py-0.5 text-foreground/80">skill:review</span>
          <span className="rounded bg-sky-400/12 px-1.5 py-0.5 text-sky-300">mcp:github</span>
          <span className="ml-auto text-muted-foreground">42 CLIs</span>
        </div>
      </div>
    );
  }

  if (kind === "automations") {
    return (
      <div className="flex h-[96px] flex-col justify-center gap-1.5 rounded-xl border border-white/8 bg-background/70 px-3 py-2">
        <div className="flex items-center justify-between rounded-md border border-white/8 bg-white/[0.03] px-2 py-1 text-[10px]">
          <span className="text-foreground/85">Nightly triage</span>
          <span className="font-mono text-[9px] text-emerald-300/90">09:00 · cron</span>
        </div>
        <div className="flex items-center justify-between rounded-md border border-white/6 bg-white/[0.02] px-2 py-1 text-[10px]">
          <span className="text-muted-foreground">pnpm test:desktop</span>
          <span className="font-mono text-[9px] text-sky-300/85">script</span>
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex h-[96px] items-end justify-center gap-2 rounded-xl border border-white/8 bg-background/70 px-4 pb-3 pt-4">
      <div className="h-[58px] w-[48%] rounded-md border border-white/10 bg-white/4 shadow-[0_8px_18px_-12px_rgba(0,0,0,0.7)]">
        <div className="flex h-3 items-center gap-0.5 border-b border-white/8 px-1.5">
          <span className="size-1 rounded-full bg-white/25" />
          <span className="size-1 rounded-full bg-white/25" />
          <span className="size-1 rounded-full bg-white/25" />
        </div>
        <div className="px-2 pt-2 font-mono text-[8.5px] text-muted-foreground/70">Themes · Ext</div>
      </div>
      <div className="absolute right-5 top-3 h-[50px] w-[38%] rounded-md border border-white/14 bg-white/6 shadow-[0_10px_20px_-12px_rgba(0,0,0,0.75)]">
        <div className="flex h-3 items-center gap-0.5 border-b border-white/8 px-1.5">
          <span className="size-1 rounded-full bg-white/25" />
          <span className="size-1 rounded-full bg-white/25" />
        </div>
        <div className="px-2 pt-2">
          <div className="h-1 w-10 rounded-full bg-white/16" />
          <div className="mt-1 h-1 w-7 rounded-full bg-white/10" />
        </div>
      </div>
    </div>
  );
}
