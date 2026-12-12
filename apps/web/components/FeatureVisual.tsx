import { AgentStatusOrb } from "./AgentStatusOrb";

export type FeatureVisualKind = "projects" | "chat" | "tools" | "windows";

export function FeatureVisual({ kind }: { kind: FeatureVisualKind }) {
  if (kind === "projects") {
    return (
      <div className="flex h-[92px] flex-col justify-center gap-1 rounded-xl border border-white/8 bg-background/70 px-3 py-2">
        <div className="flex items-center gap-2 text-[11px] text-foreground/80">
          <span className="size-1.5 rounded-full bg-white/30" />
          acme
          <span className="ml-auto font-mono text-[10px] text-muted-foreground/70">main</span>
        </div>
        <div className="ml-3 flex items-center gap-2 text-[11px] text-muted-foreground">
          <span className="size-1.5 rounded-full bg-emerald-400/80" />
          shell
        </div>
        <div className="ml-3 flex items-center gap-2 rounded-md bg-white/5 px-1.5 py-0.5 text-[11px] text-foreground/80">
          <AgentStatusOrb state="thinking" />
          review
        </div>
      </div>
    );
  }

  if (kind === "chat") {
    return (
      <div className="flex h-[92px] overflow-hidden rounded-xl border border-white/8 bg-background/70">
        <div className="flex flex-1 flex-col px-3 py-2">
          <div className="text-[10px] text-muted-foreground">chat</div>
          <div className="mt-2 h-1.5 w-16 rounded-full bg-white/12" />
          <div className="mt-1.5 h-1.5 w-10 rounded-full bg-white/8" />
          <div className="mt-1.5 h-1.5 w-12 rounded-full bg-amber-400/35" />
        </div>
        <div className="feature-split-rule w-px bg-white/40" />
        <div className="flex flex-1 flex-col px-3 py-2">
          <div className="text-[10px] text-muted-foreground">shell</div>
          <div className="mt-2 h-1.5 w-14 rounded-full bg-white/12" />
          <div className="mt-1.5 h-1.5 w-11 rounded-full bg-white/8" />
        </div>
      </div>
    );
  }

  if (kind === "tools") {
    return (
      <div className="flex h-[92px] overflow-hidden rounded-xl border border-white/8 bg-background/70">
        <div className="flex flex-1 flex-col justify-center gap-1.5 px-3 py-2">
          <div className="h-1.5 w-16 rounded-full bg-white/10" />
          <div className="h-1.5 w-12 rounded-full bg-white/8" />
          <div className="h-1.5 w-14 rounded-full bg-white/8" />
        </div>
        <div className="flex w-[72px] flex-col gap-1 border-l border-white/10 bg-white/4 px-2 py-2">
          <div className="rounded bg-white/8 px-1.5 py-0.5 text-[9px] text-foreground/70">Files</div>
          <div className="rounded px-1.5 py-0.5 text-[9px] text-muted-foreground">Git</div>
          <div className="rounded px-1.5 py-0.5 text-[9px] text-muted-foreground">Ext</div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex h-[92px] items-end justify-center gap-2 rounded-xl border border-white/8 bg-background/70 px-4 pb-3 pt-4">
      <div className="h-[58px] w-[46%] rounded-md border border-white/10 bg-white/4 shadow-[0_8px_18px_-12px_rgba(0,0,0,0.7)]">
        <div className="flex h-3 items-center gap-0.5 border-b border-white/8 px-1.5">
          <span className="size-1 rounded-full bg-white/25" />
          <span className="size-1 rounded-full bg-white/25" />
          <span className="size-1 rounded-full bg-white/25" />
        </div>
      </div>
      <div className="absolute right-5 top-3 h-[48px] w-[38%] rounded-md border border-white/12 bg-white/6 shadow-[0_10px_20px_-12px_rgba(0,0,0,0.75)]">
        <div className="flex h-3 items-center gap-0.5 border-b border-white/8 px-1.5">
          <span className="size-1 rounded-full bg-white/25" />
          <span className="size-1 rounded-full bg-white/25" />
        </div>
        <div className="px-2 pt-2">
          <div className="h-1 w-10 rounded-full bg-white/14" />
          <div className="mt-1 h-1 w-7 rounded-full bg-white/8" />
        </div>
      </div>
    </div>
  );
}
