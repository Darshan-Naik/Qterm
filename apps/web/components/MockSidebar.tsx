import type { AgentStatus } from "./AgentStatusOrb";
import { MockIcon } from "./MockIcon";
import { MockPlaceHeader } from "./MockPlaceHeader";
import { MockProjectRow } from "./MockProjectRow";
import { MockSidebarRow } from "./MockSidebarRow";

/** The sidebar, with projects listed by the computer they are on. */
export function MockSidebar({ focused }: { focused: AgentStatus | null }) {
  return (
    <aside className="hidden w-[212px] shrink-0 flex-col border-r border-white/7 bg-rail px-2 pt-2 sm:flex">
      <div className="flex items-center gap-1 text-muted-foreground">
        <span className="flex h-8 flex-1 items-center gap-2 rounded-md bg-white/4 px-2.5 text-[12px] text-foreground/85">
          <MockIcon name="compose" />
          New
        </span>
        <span className="flex size-7 items-center justify-center">
          <MockIcon name="search" />
        </span>
        <span className="flex size-7 items-center justify-center">
          <MockIcon name="more" />
        </span>
      </div>
      <div className="mt-3 space-y-0.5">
        <MockPlaceHeader name="This Mac" />
        <MockProjectRow name="acme-web" color="#fbbf24" />
        <MockSidebarRow label="Checkout flow" agent="agent" status={focused} time="now" focused />
        <MockSidebarRow label="shell" time="2m" />
      </div>
      <div className="mt-3 space-y-0.5">
        <MockPlaceHeader name="devbox" status="ok" />
        <MockProjectRow name="acme-api" color="#34d399" />
        <MockSidebarRow label="Fix flaky spec" agent="agent" status="thinking" />
        <MockSidebarRow label="dev server" time="1h" />
      </div>
      <div className="mt-3">
        <MockPlaceHeader name="build vm" status="off" folded />
      </div>
    </aside>
  );
}
