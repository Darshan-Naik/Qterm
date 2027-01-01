import { MockIcon } from "./MockIcon";

/** The app's title bar: history, where you are, and the tools on the right. */
export function MockTopBar({ place, title }: { place: string; title?: string }) {
  return (
    <div className="flex h-10 items-center gap-3 border-b border-white/7 bg-rail px-3 text-muted-foreground">
      <span className="flex items-center gap-1.5">
        <span className="size-2.5 rounded-full bg-[#ff5f57]" />
        <span className="size-2.5 rounded-full bg-[#febc2e]" />
        <span className="size-2.5 rounded-full bg-[#28c840]" />
      </span>
      <span className="hidden items-center gap-2.5 sm:flex">
        <MockIcon name="panelLeft" />
        <MockIcon name="back" />
        <MockIcon name="forward" className="opacity-40" />
      </span>
      <span className="flex min-w-0 flex-1 items-center justify-center gap-1.5 text-[12px]">
        <span className="truncate">{place}</span>
        {title ? (
          <>
            <MockIcon name="forward" size={11} />
            <span className="truncate font-medium text-foreground/90">{title}</span>
          </>
        ) : null}
      </span>
      <span className="hidden items-center gap-3 md:flex">
        <MockIcon name="usage" />
        <span className="flex items-center gap-1 text-[11px]">
          <MockIcon name="branch" size={12} />
          main
        </span>
        <MockIcon name="cup" />
        <MockIcon name="terminal" />
        <MockIcon name="play" size={12} />
      </span>
      <MockIcon name="panelRight" className="text-foreground/80" />
    </div>
  );
}
