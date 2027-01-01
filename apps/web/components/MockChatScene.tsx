import { MockComposer } from "./MockComposer";
import { MockQuestion } from "./MockQuestion";
import { MockTerminal } from "./MockTerminal";

/** A chat with an agent, split beside a terminal. */
export function MockChatScene({ needsInput }: { needsInput: boolean }) {
  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-[1.25] flex-col gap-3 p-3">
        <div className="min-h-0 flex-1 space-y-3 overflow-hidden text-[12.5px] leading-relaxed">
          <p className="ml-auto w-fit max-w-[88%] rounded-xl bg-white/6 px-3 py-2 text-foreground/90">
            Rotate session tokens every 12 hours.
          </p>
          <p className="text-foreground/85">I will shorten the lifetime and add a test for the refresh path.</p>
          <div className="space-y-1 font-mono text-[10.5px] text-muted-foreground">
            <p className="truncate rounded-md border border-white/8 px-2.5 py-1.5">Edit src/auth/tokens.ts</p>
            <p className="truncate rounded-md border border-white/8 px-2.5 py-1.5">Run pnpm test session</p>
          </div>
          {needsInput ? <MockQuestion /> : <p className="text-muted-foreground">Working…</p>}
        </div>
        <MockComposer />
      </div>
      <div className="hidden min-w-0 flex-1 border-l border-white/7 md:flex">
        <MockTerminal
          lines={[
            { text: "acme-web % git status", tone: "muted" },
            { text: "On branch main", tone: "fg" },
            { text: "acme-web % pnpm test", tone: "muted" },
            { text: "✓ session.test.ts", tone: "ok" },
            { text: "✓ tokens.test.ts", tone: "ok" },
          ]}
        />
      </div>
    </div>
  );
}
