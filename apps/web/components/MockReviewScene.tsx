/** Realistic mock of Qterm 2.5 Shiki file/diff view with inline blame and line review notes. */
export function MockReviewScene() {
  return (
    <div className="flex min-w-0 flex-1 flex-col bg-background">
      <div className="flex h-8 items-stretch border-b border-white/6 bg-sidebar/70 text-[11px]">
        <div className="flex items-center gap-2 border-r border-white/6 px-3 text-muted-foreground/75">
          <span className="size-1.5 rounded-full bg-emerald-400/80" />
          api-auth
        </div>
        <div className="relative flex items-center gap-2 border-r border-white/6 bg-background px-3 text-foreground">
          <span className="absolute inset-x-0 top-0 h-[2px] bg-sky-400/80" />
          <span className="font-mono">tokens.ts</span>
          <span className="size-1.5 rounded-full bg-amber-400" />
        </div>
        <div className="flex items-center gap-1.5 px-3 text-muted-foreground/60">
          <span className="font-mono">session.test.ts</span>
        </div>
      </div>

      <div className="flex items-center justify-between border-b border-white/6 bg-sidebar/30 px-3.5 py-1.5 font-mono text-[10.5px] text-muted-foreground">
        <span>src/auth/tokens.ts</span>
        <span className="text-emerald-400/80">Auto-saved</span>
      </div>

      <div className="relative flex-1 overflow-hidden px-3 py-3 font-mono text-[11.5px] leading-6">
        <div className="flex items-baseline gap-3 px-1.5 text-muted-foreground/55">
          <span className="w-5 text-right text-[10px]">18</span>
          <span>
            <span className="text-violet-400">export async function</span>{" "}
            <span className="text-sky-300">rotateSessionToken</span>
            <span className="text-foreground/80">(id: string) {"{"}</span>
          </span>
        </div>
        <div className="flex items-baseline gap-3 bg-rose-500/10 px-1.5">
          <span className="w-5 text-right text-[10px] text-rose-400/70">19</span>
          <span className="text-rose-200/80">- const ttl = 60 * 60 * 24;</span>
        </div>
        <div className="flex items-baseline gap-3 bg-emerald-500/10 px-1.5">
          <span className="w-5 text-right text-[10px] text-emerald-400/80">19</span>
          <span className="text-emerald-200/90">+ const ttl = 60 * 60 * 12;</span>
          <span className="ml-4 hidden text-[10.5px] text-muted-foreground/50 md:inline">
            Maya, 12 minutes ago · tighten token TTL
          </span>
        </div>
        <div className="flex items-baseline gap-3 px-1.5 text-foreground/80">
          <span className="w-5 text-right text-[10px] text-amber-400/90">+ 20</span>
          <span>
            <span className="text-violet-400">const</span> next ={" "}
            <span className="text-violet-400">await</span>{" "}
            <span className="text-sky-300">signToken</span>(id, ttl);
          </span>
        </div>

        <div className="my-2 ml-8 max-w-md rounded-lg border border-amber-400/25 bg-card/90 px-3 py-2 font-sans text-[11.5px] shadow-md">
          <div className="flex items-center justify-between text-[10px] text-amber-300/90">
            <span>Review note · line 20</span>
            <span className="font-mono text-muted-foreground">tokens.ts</span>
          </div>
          <p className="mt-1 text-foreground/90">
            Also revoke the previous refresh token inside the same transaction.
          </p>
        </div>

        <div className="flex items-baseline gap-3 px-1.5 text-muted-foreground/65">
          <span className="w-5 text-right text-[10px]">21</span>
          <span>
            <span className="text-violet-400">return</span> {"{ token: next, expiresIn: ttl }"};
          </span>
        </div>
        <div className="flex items-baseline gap-3 px-1.5 text-muted-foreground/55">
          <span className="w-5 text-right text-[10px]">22</span>
          <span>{"}"}</span>
        </div>

        <div className="mt-5 flex items-center justify-between rounded-lg border border-white/10 bg-sidebar/90 px-3 py-2 font-sans text-[11.5px]">
          <span className="text-muted-foreground">2 review notes queued</span>
          <span className="rounded-md bg-white/10 px-2.5 py-1 text-[11px] font-medium text-foreground">
            Send to api-auth
          </span>
        </div>
      </div>
    </div>
  );
}
