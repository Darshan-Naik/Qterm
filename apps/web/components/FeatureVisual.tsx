import { AgentStatusOrb } from "./AgentStatusOrb";

export type FeatureVisualKind =
  | "review"
  | "worktrees"
  | "chat"
  | "browser"
  | "notch"
  | "usage"
  | "control"
  | "palette"
  | "windows";

const FRAME = "h-[96px] overflow-hidden rounded-xl border border-white/8 bg-background/70";

/** A small picture over a feature card. Decoration: the card's words say what it is. */
export function FeatureVisual({ kind }: { kind: FeatureVisualKind }) {
  if (kind === "review") {
    return (
      <div aria-hidden="true" className={`${FRAME} flex flex-col justify-center gap-1.5 px-3 font-mono text-[10px]`}>
        <div className="truncate rounded bg-rose-500/10 px-2 py-0.5 text-rose-200/90">- const ttl = 86400;</div>
        <div className="truncate rounded bg-emerald-500/12 px-2 py-0.5 text-emerald-200/90">+ const ttl = 43200;</div>
        <div className="flex items-center justify-between px-1 font-sans text-amber-300">
          <span>Note on line 20</span>
          <span className="text-muted-foreground">Blame · History</span>
        </div>
      </div>
    );
  }

  if (kind === "worktrees") {
    const rows = [
      { branch: "feat/checkout", state: "Active", look: "bg-primary/15 text-primary" },
      { branch: "fix/promo-tax", state: "Merged", look: "bg-ok/15 text-ok" },
      { branch: "spike/cache", state: "Unused", look: "bg-white/8 text-muted-foreground" },
    ];
    return (
      <div aria-hidden="true" className={`${FRAME} flex flex-col justify-center gap-1.5 px-3 text-[11px]`}>
        {rows.map((row) => (
          <div key={row.branch} className="flex items-center justify-between gap-2">
            <span className="truncate font-mono text-[10.5px] text-foreground/85">{row.branch}</span>
            <span className={`shrink-0 rounded px-1.5 py-px text-[9.5px] font-medium ${row.look}`}>{row.state}</span>
          </div>
        ))}
      </div>
    );
  }

  if (kind === "chat") {
    return (
      <div aria-hidden="true" className={`${FRAME} flex`}>
        <div className="flex flex-1 flex-col justify-between px-3 py-2.5">
          <div className="text-[10px] text-muted-foreground">Queued · 1</div>
          <div className="space-y-1.5">
            <div className="h-1.5 w-20 rounded-full bg-white/14" />
            <div className="h-1.5 w-14 rounded-full bg-emerald-400/35" />
          </div>
        </div>
        <div className="feature-split-rule w-px bg-white/20" />
        <div className="flex w-[42%] flex-col justify-between px-2.5 py-2.5">
          <div className="font-mono text-[10px] text-muted-foreground">/btw</div>
          <div className="space-y-1.5">
            <div className="h-1.5 w-12 rounded-full bg-sky-400/30" />
            <div className="h-1.5 w-9 rounded-full bg-white/10" />
          </div>
        </div>
      </div>
    );
  }

  if (kind === "browser") {
    return (
      <div aria-hidden="true" className={`${FRAME} flex flex-col`}>
        <div className="flex items-center gap-1.5 border-b border-white/6 px-2.5 py-1 font-mono text-[9.5px] text-muted-foreground">
          <span className="size-1.5 rounded-full bg-ok" />
          localhost:3000
          <span className="ml-auto rounded bg-sky-400/15 px-1 text-[9px] text-sky-300">Annotate</span>
        </div>
        <div className="flex flex-1 items-center justify-between gap-2 px-3">
          <div className="space-y-1.5">
            <div className="h-1.5 w-16 rounded-full bg-white/14" />
            <div className="h-4 w-20 rounded border border-sky-400/50 bg-sky-400/12" />
          </div>
          <div className="rounded border border-white/8 bg-white/[0.04] px-2 py-1 font-mono text-[9px] text-ok">200</div>
        </div>
      </div>
    );
  }

  if (kind === "notch") {
    return (
      <div aria-hidden="true" className={`${FRAME} flex flex-col items-center px-3`}>
        <div className="flex w-[86%] flex-col gap-1.5 rounded-b-2xl border-x border-b border-white/12 bg-black px-3 pb-2.5 pt-2">
          <div className="flex items-center justify-between text-[10px]">
            <span className="flex items-center gap-1.5 text-foreground/90">
              <AgentStatusOrb state="thinking" />
              api-auth
            </span>
            <span className="font-mono text-[9px] text-ok">Reply</span>
          </div>
          <div className="flex items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.04] px-2 py-1 font-mono text-[9px] text-muted-foreground">
            <span className="text-sky-300">/test</span>
            <span className="text-foreground/70">@routes.ts</span>
          </div>
        </div>
      </div>
    );
  }

  if (kind === "usage") {
    return (
      <div aria-hidden="true" className={`${FRAME} flex flex-col justify-between px-3 py-2.5`}>
        <div className="flex items-center justify-between text-[10px]">
          <span className="font-medium text-foreground/85">Plan limit</span>
          <span className="font-mono text-[9.5px] text-ok">38% used</span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
          <div className="h-full w-[38%] rounded-full bg-emerald-400/75" />
        </div>
        <div className="flex flex-wrap items-center gap-1 font-mono text-[9px]">
          <span className="rounded bg-white/7 px-1.5 py-0.5 text-foreground/80">skill:review</span>
          <span className="rounded bg-sky-400/12 px-1.5 py-0.5 text-sky-300">mcp:linear</span>
        </div>
      </div>
    );
  }

  if (kind === "control") {
    return (
      <div aria-hidden="true" className={`${FRAME} flex flex-col justify-center gap-1 px-3 font-mono text-[10px]`}>
        <div className="truncate text-muted-foreground">
          <span className="text-ok">$</span> q-term create --name api-tests
        </div>
        <div className="truncate text-muted-foreground">
          <span className="text-ok">$</span> q-term split right
        </div>
        <div className="truncate text-muted-foreground">
          <span className="text-ok">$</span> q-term notify &quot;tests green&quot;
        </div>
      </div>
    );
  }

  if (kind === "palette") {
    return (
      <div aria-hidden="true" className={`${FRAME} px-3 py-2 text-[10.5px]`}>
        <div className="flex items-center justify-between border-b border-white/8 pb-1.5 font-mono text-foreground/85">
          <span>checkout</span>
          <span className="rounded bg-white/8 px-1.5 text-[9.5px] text-muted-foreground">⌘⇧P</span>
        </div>
        <div className="mt-1.5 flex items-center justify-between rounded-md bg-white/[0.06] px-2 py-0.5 text-foreground">
          <span>feat/checkout</span>
          <span className="font-mono text-[9.5px] text-muted-foreground">session</span>
        </div>
        <div className="flex items-center justify-between px-2 py-0.5 text-muted-foreground">
          <span>src/checkout/tax.ts</span>
          <span className="font-mono text-[9.5px]">file</span>
        </div>
      </div>
    );
  }

  return (
    <div aria-hidden="true" className={`${FRAME} relative flex items-end justify-center gap-2 px-4 pb-3 pt-4`}>
      <div className="h-[58px] w-[48%] rounded-md border border-white/10 bg-white/4">
        <div className="flex h-3 items-center gap-0.5 border-b border-white/8 px-1.5">
          <span className="size-1 rounded-full bg-white/25" />
          <span className="size-1 rounded-full bg-white/25" />
          <span className="size-1 rounded-full bg-white/25" />
        </div>
        <div className="px-2 pt-2 font-mono text-[8.5px] text-muted-foreground">Extensions</div>
      </div>
      <div className="absolute right-5 top-3 h-[50px] w-[38%] rounded-md border border-white/14 bg-card">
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
