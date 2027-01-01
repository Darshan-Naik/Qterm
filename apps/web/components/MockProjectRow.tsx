export function MockProjectRow({ name, color }: { name: string; color: string }) {
  return (
    <div className="flex items-center gap-2.5 rounded-md px-2 py-1.5 text-[12px] text-foreground/85">
      <span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: color }} />
      <span className="min-w-0 flex-1 truncate">{name}</span>
    </div>
  );
}
