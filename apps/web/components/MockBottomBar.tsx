/** Hero mock of the workspace bottom status strip. */
export function MockBottomBar() {
  return (
    <div className="flex h-7 items-center justify-between border-t border-white/6 bg-sidebar px-3 text-[10px] text-muted-foreground/80">
      <span className="flex items-center gap-2">
        <span className="size-1.5 rounded-full bg-emerald-400/80" />
        Session ready
      </span>
      <span className="hidden sm:inline">Extensions</span>
    </div>
  );
}
