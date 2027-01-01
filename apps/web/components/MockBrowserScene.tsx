import { MockIcon } from "./MockIcon";

/** The built-in browser, with an element annotated and the Network log under it. */
export function MockBrowserScene() {
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex items-center gap-2 border-b border-white/7 px-3 py-1.5 font-mono text-[10.5px] text-muted-foreground">
        <MockIcon name="back" size={12} />
        <MockIcon name="forward" size={12} className="opacity-40" />
        <span className="min-w-0 flex-1 truncate rounded-md bg-white/5 px-2 py-0.5">localhost:3000/checkout</span>
      </div>
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-4">
        <div className="w-full max-w-[280px] space-y-3">
          <div className="h-2.5 w-24 rounded bg-white/14" />
          <div className="h-9 rounded-lg border border-white/10" />
          <div className="h-9 rounded-lg border border-white/10" />
          <div className="relative rounded-lg border border-sky-400/70 bg-sky-400/15 px-3 py-2 text-center text-[11.5px] font-medium text-sky-200">
            Complete order
            <span className="absolute -right-1.5 -top-2 rounded bg-sky-300 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-background">
              1
            </span>
          </div>
          <div className="rounded-lg border border-white/12 bg-card px-3 py-2 text-[11.5px] text-foreground/90">
            Make this the same height as the fields.
          </div>
        </div>
      </div>
      <div className="border-t border-white/7 bg-rail px-3 py-2 font-mono text-[10.5px] text-muted-foreground">
        <div className="flex gap-3 pb-1">
          <span className="text-foreground">Network</span>
          <span>Console</span>
        </div>
        <div className="flex justify-between gap-3">
          <span className="truncate">POST /api/cart</span>
          <span className="text-ok">200</span>
        </div>
      </div>
    </div>
  );
}
