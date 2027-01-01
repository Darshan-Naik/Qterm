import { cn } from "@/lib/cn";
import { MockIcon, type MockIconName } from "./MockIcon";

export type MockTab = { label: string; icon: MockIconName; active?: boolean };

/** The tabs over the workspace. The one in front carries its project's colour. */
export function MockTabStrip({ tabs }: { tabs: readonly MockTab[] }) {
  return (
    <div className="flex h-9 shrink-0 items-stretch border-b border-white/7">
      {tabs.map((tab) => (
        <span
          key={tab.label}
          className={cn(
            "relative flex min-w-0 items-center gap-2 border-r border-white/7 px-3 text-[12px]",
            tab.active ? "bg-white/3 text-foreground" : "text-muted-foreground",
          )}
        >
          {tab.active ? <span className="absolute inset-x-0 top-0 h-[2px] bg-[#fbbf24]" /> : null}
          <MockIcon name={tab.icon} size={13} />
          <span className="truncate">{tab.label}</span>
          {tab.active ? <MockIcon name="close" size={11} className="text-muted-foreground" /> : null}
        </span>
      ))}
    </div>
  );
}
