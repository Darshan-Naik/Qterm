/** Hero mock of WorkspaceTopBar: back/forward, location label, tools toggle. No brand. */
export function MockTopBar({ title }: { title: string }) {
  return (
    <div className="flex h-9 items-center gap-1.5 border-b border-white/6 bg-sidebar px-2.5">
      <span className="mr-1 flex items-center gap-1.5 pl-0.5">
        <span className="size-2.5 rounded-full bg-[#ff5f57]" />
        <span className="size-2.5 rounded-full bg-[#febc2e]" />
        <span className="size-2.5 rounded-full bg-[#28c840]" />
      </span>

      <span className="flex size-6 items-center justify-center rounded-md text-muted-foreground/80" aria-hidden="true">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect width="18" height="18" x="3" y="3" rx="2" />
          <path d="M9 3v18" />
        </svg>
      </span>

      <span className="flex items-center gap-0.5 text-muted-foreground/70">
        <span className="flex size-6 items-center justify-center rounded-md" aria-hidden="true">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="m15 18-6-6 6-6" />
          </svg>
        </span>
        <span className="flex size-6 items-center justify-center rounded-md opacity-40" aria-hidden="true">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="m9 18 6-6-6-6" />
          </svg>
        </span>
      </span>

      <span className="min-w-0 flex-1 truncate px-1 text-[12.5px] font-medium text-foreground/90">{title}</span>

      <span className="hidden font-mono text-[10px] text-muted-foreground/70 sm:inline">main</span>

      <span
        className="flex size-6 items-center justify-center rounded-md bg-white/6 text-muted-foreground"
        aria-hidden="true"
        title="Show tools"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect width="18" height="18" x="3" y="3" rx="2" />
          <path d="M15 3v18" />
        </svg>
      </span>
    </div>
  );
}
