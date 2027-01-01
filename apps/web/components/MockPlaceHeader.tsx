import { MockIcon } from "./MockIcon";

/** Over one computer's projects in the sidebar: its name and how it is connected. */
export function MockPlaceHeader({ name, status, folded = false }: { name: string; status?: "ok" | "off"; folded?: boolean }) {
  return (
    <div className="flex h-7 items-center gap-1.5 pl-1.5 text-[10px] font-medium uppercase tracking-[0.1em] text-muted-foreground">
      <MockIcon name={folded ? "forward" : "down"} size={10} />
      {status ? <span className={`size-1.5 rounded-full ${status === "ok" ? "bg-ok" : "bg-white/30"}`} /> : null}
      <span className="truncate">{name}</span>
    </div>
  );
}
