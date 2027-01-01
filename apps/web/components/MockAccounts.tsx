import { MockIcon } from "./MockIcon";

const ACCOUNTS = [
  { name: "Work", about: "you@work.example", picked: true },
  { name: "Personal", about: "you@home.example", picked: false },
] as const;

/** The account menu beside the model in the chat box. */
export function MockAccounts() {
  return (
    <div aria-hidden="true" className="flex flex-col items-end gap-2">
      <div className="w-full max-w-[300px] rounded-lg border border-white/12 bg-card p-1 shadow-[0_18px_40px_-20px_rgba(0,0,0,0.8)]">
        {ACCOUNTS.map((account) => (
          <div
            key={account.name}
            className={`flex items-center gap-2 rounded-md px-2.5 py-1.5 ${account.picked ? "bg-white/7" : ""}`}
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[12.5px] text-foreground">{account.name}</span>
              <span className="block truncate text-[11px] text-muted-foreground">{account.about}</span>
            </span>
            <MockIcon name="check" size={13} className={account.picked ? "text-primary" : "invisible"} />
          </div>
        ))}
      </div>
      <div className="flex w-full items-center justify-end gap-3 rounded-2xl border border-white/8 bg-rail px-3 py-2.5 text-[11.5px] text-muted-foreground">
        <span className="mr-auto">Ask anything</span>
        <span className="flex items-center gap-1 text-foreground/90">
          <MockIcon name="user" size={12} />
          Work
        </span>
        <span className="flex items-center gap-1">
          <MockIcon name="agent" size={12} className="text-[#d98b6a]" />
          Claude Code
        </span>
      </div>
    </div>
  );
}
