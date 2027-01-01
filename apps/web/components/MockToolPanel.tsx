import { cn } from "@/lib/cn";
import { MockIcon, type MockIconName } from "./MockIcon";

const TABS: readonly { id: "files" | "git" | "session"; icon: MockIconName }[] = [
  { id: "files", icon: "files" },
  { id: "git", icon: "branch" },
  { id: "session", icon: "stack" },
];

const FILES: readonly { name: string; icon: MockIconName; depth: number; changed?: boolean }[] = [
  { name: "src", icon: "folder", depth: 0 },
  { name: "auth", icon: "folder", depth: 1 },
  { name: "tokens.ts", icon: "file", depth: 2, changed: true },
  { name: "session.test.ts", icon: "file", depth: 2, changed: true },
  { name: "checkout", icon: "folder", depth: 1 },
  { name: "package.json", icon: "file", depth: 0 },
  { name: "README.md", icon: "file", depth: 0 },
];

/** The right panel: its sections are icons, and the names are in tooltips. */
export function MockToolPanel({ view }: { view: "files" | "git" }) {
  const rows = view === "git" ? FILES.filter((file) => file.changed).map((file) => ({ ...file, depth: 0 })) : FILES;

  return (
    <aside className="hidden w-[196px] shrink-0 flex-col border-l border-white/7 bg-rail lg:flex">
      <div className="flex h-9 items-center gap-1 border-b border-white/7 px-2 text-muted-foreground">
        {TABS.map((tab) => (
          <span
            key={tab.id}
            className={cn("flex size-7 items-center justify-center rounded-md", tab.id === view && "bg-white/9 text-foreground")}
          >
            <MockIcon name={tab.icon} />
          </span>
        ))}
      </div>
      {view === "git" ? <p className="px-3 pt-3 text-[10px] font-medium uppercase tracking-[0.1em] text-muted-foreground">Changes · 2</p> : null}
      <ul className="space-y-0.5 p-2 text-[11.5px] text-muted-foreground">
        {rows.map((file) => (
          <li key={file.name} className="flex items-center gap-2 px-1.5 py-1" style={{ paddingLeft: 6 + file.depth * 12 }}>
            <MockIcon name={file.icon} size={12} />
            <span className={cn("min-w-0 flex-1 truncate", file.changed && "text-warn")}>{file.name}</span>
            {file.changed ? <span className="font-mono text-[10px] text-warn">M</span> : null}
          </li>
        ))}
      </ul>
      {view === "git" ? (
        <div className="mt-auto border-t border-white/7 p-2.5">
          <div className="rounded-md border border-white/10 px-2 py-1.5 text-[11px] text-muted-foreground">Commit message</div>
          <div className="mt-2 rounded-md bg-white/9 py-1 text-center text-[11px] text-foreground">Commit</div>
        </div>
      ) : null}
    </aside>
  );
}
