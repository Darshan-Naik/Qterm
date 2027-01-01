import { MockIcon } from "./MockIcon";

/** The chat box: attach, the permission mode, the agent, dictation and send. */
export function MockComposer() {
  return (
    <div className="rounded-2xl border border-white/8 bg-rail px-3 pb-2 pt-2.5">
      <p className="text-[12px] text-muted-foreground">Ask anything</p>
      <div className="mt-2.5 flex items-center gap-2.5 text-[11px] text-muted-foreground">
        <MockIcon name="plus" size={13} />
        <span className="flex items-center gap-1 text-red-400">
          <MockIcon name="shieldOff" size={12} />
          <span className="whitespace-nowrap">Full access</span>
        </span>
        <span className="ml-auto flex min-w-0 items-center gap-1">
          <MockIcon name="agent" size={12} className="text-[#d98b6a]" />
          <span className="truncate">Claude Code</span>
          <MockIcon name="down" size={10} />
        </span>
        <MockIcon name="mic" size={12} />
        <span className="flex size-6 items-center justify-center rounded-full bg-foreground text-background">
          <MockIcon name="send" size={12} />
        </span>
      </div>
    </div>
  );
}
