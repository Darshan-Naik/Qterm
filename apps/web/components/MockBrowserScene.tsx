/** Realistic mock of Qterm 2.0 built-in browser with visual annotations and Network inspector. */
export function MockBrowserScene() {
  return (
    <div className="grid min-w-0 flex-1 grid-cols-1 bg-background sm:grid-cols-[1fr_250px]">
      <div className="flex flex-col border-r border-white/6 p-4">
        <div className="text-[11px] font-medium text-muted-foreground">Chat · ui-polish</div>
        <div className="mt-3 space-y-3 text-[12px] leading-relaxed">
          <div className="ml-auto max-w-[85%] rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2 text-foreground/90">
            Browser annotation on <span className="font-mono text-[11px] text-sky-300">#checkout-cta</span>:
            align button height with input and tighten shadow.
          </div>
          <div className="space-y-1.5 text-foreground/85">
            <p className="text-[11px] text-muted-foreground">Agent</p>
            <p>Updated button height to 36px in CheckoutBar.tsx and verified the live preview.</p>
            <div className="inline-flex items-center gap-2 rounded-md border border-white/8 bg-card/70 px-2.5 py-1 font-mono text-[10.5px] text-emerald-300/90">
              <span>1 file changed</span>
              <span className="text-muted-foreground">·</span>
              <span className="text-muted-foreground">6s</span>
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-col bg-sidebar/40">
        <div className="flex items-center gap-1.5 border-b border-white/6 px-2.5 py-1.5 font-mono text-[10.5px] text-muted-foreground">
          <span className="size-2 rounded-full bg-emerald-400/80" />
          <span className="truncate">localhost:3000/checkout</span>
        </div>
        <div className="relative flex flex-1 flex-col justify-center gap-2.5 p-4">
          <div className="h-2.5 w-24 rounded bg-white/12" />
          <div className="h-8 rounded-lg border border-white/10 bg-background/70" />
          <div className="relative rounded-lg border border-sky-400/70 bg-sky-400/15 px-3 py-2 text-center text-[11px] font-medium text-sky-200 ring-2 ring-sky-400/20">
            Complete order
            <span className="absolute -right-1.5 -top-2 rounded bg-sky-400 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-background">
              #1
            </span>
          </div>
        </div>
        <div className="border-t border-white/6 bg-background/80 px-2.5 py-2 font-mono text-[10px]">
          <div className="flex items-center gap-3 pb-1 text-muted-foreground">
            <span className="text-foreground">Network</span>
            <span>Console</span>
          </div>
          <div className="flex items-center justify-between text-muted-foreground/85">
            <span className="truncate">POST /api/cart</span>
            <span className="text-emerald-400">200 · 18ms</span>
          </div>
        </div>
      </div>
    </div>
  );
}
