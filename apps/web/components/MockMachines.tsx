import { MockIcon } from "./MockIcon";
import { MockMachineRow } from "./MockMachineRow";
import { MockSidebar } from "./MockSidebar";

/** One machine's page in the app, beside the sidebar that lists it. */
export function MockMachines() {
  return (
    <div
      aria-hidden="true"
      className="overflow-hidden rounded-xl border border-white/12 bg-background shadow-[0_32px_70px_-32px_rgba(0,0,0,0.85)]"
    >
      <div className="flex">
        <MockSidebar focused={null} />
        <div className="min-w-0 flex-1 space-y-4 p-4">
          <div className="flex items-center gap-2">
            <span className="size-1.5 rounded-full bg-ok" />
            <span className="text-[14px] font-semibold text-foreground">devbox</span>
            <span className="ml-auto flex items-center gap-1.5 rounded-md border border-white/12 px-2 py-1 text-[11px] text-foreground/90">
              <MockIcon name="terminal" size={12} />
              Open terminal
            </span>
          </div>
          <div>
            <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">Connection</p>
            <div className="rounded-lg border border-white/8 bg-card/60">
              <MockMachineRow name="Status" hint="Connected over SSH, me@devbox" control="Disconnect" />
            </div>
          </div>
          <div>
            <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">Ports</p>
            <div className="divide-y divide-white/6 rounded-lg border border-white/8 bg-card/60">
              <MockMachineRow name="localhost:5173" hint="vite · acme-api" control="Open" />
              <MockMachineRow name="Port 8080" hint="Running there" control="Open here" />
            </div>
          </div>
          <div>
            <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">Providers</p>
            <div className="divide-y divide-white/6 rounded-lg border border-white/8 bg-card/60">
              <MockMachineRow name="Claude Code" hint="Connected" />
              <MockMachineRow name="Codex" hint="Not signed in" control="Sign in" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
