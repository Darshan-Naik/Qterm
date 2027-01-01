/** A diff with blame and a note on a line, ready to send to the agent. */
export function MockReviewScene() {
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="border-b border-white/7 px-3.5 py-1.5 font-mono text-[10.5px] text-muted-foreground">
        src/auth/tokens.ts
      </div>
      <div className="min-h-0 flex-1 overflow-hidden px-2 py-3 font-mono text-[11px] leading-6 sm:text-[11.5px]">
        <div className="flex gap-3 px-1.5 text-muted-foreground">
          <span className="w-5 shrink-0 text-right">18</span>
          <span className="truncate">export async function rotate(id: string) {"{"}</span>
        </div>
        <div className="flex gap-3 bg-rose-500/10 px-1.5 text-rose-200/90">
          <span className="w-5 shrink-0 text-right">19</span>
          <span className="truncate">- const ttl = 60 * 60 * 24;</span>
        </div>
        <div className="flex gap-3 bg-emerald-500/10 px-1.5 text-emerald-200/90">
          <span className="w-5 shrink-0 text-right">19</span>
          <span className="truncate">+ const ttl = 60 * 60 * 12;</span>
          <span className="ml-auto hidden text-[10px] text-muted-foreground xl:inline">Ada, 12 min ago</span>
        </div>
        <div className="flex gap-3 px-1.5 text-foreground/80">
          <span className="w-5 shrink-0 text-right">20</span>
          <span className="truncate">const next = await sign(id, ttl);</span>
        </div>
        <div className="my-2 ml-9 max-w-md rounded-lg border border-white/12 bg-card px-3 py-2 font-sans text-[11.5px]">
          <p className="text-[10px] text-muted-foreground">Note on line 20</p>
          <p className="mt-1 leading-snug text-foreground/90">Revoke the old refresh token in the same transaction.</p>
        </div>
        <div className="flex gap-3 px-1.5 text-muted-foreground">
          <span className="w-5 shrink-0 text-right">21</span>
          <span className="truncate">return {"{ token: next, expiresIn: ttl }"};</span>
        </div>
        <div className="flex gap-3 px-1.5 text-muted-foreground">
          <span className="w-5 shrink-0 text-right">22</span>
          <span>{"}"}</span>
        </div>
      </div>
      <div className="m-3 flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-rail px-3 py-2 text-[11.5px]">
        <span className="truncate text-muted-foreground">1 review note</span>
        <span className="shrink-0 rounded-md bg-foreground px-2.5 py-1 text-[11px] font-medium text-background">
          Send to agent
        </span>
      </div>
    </div>
  );
}
