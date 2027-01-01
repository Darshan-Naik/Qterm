import { MockAccounts } from "./MockAccounts";
import { MockSharedServers } from "./MockSharedServers";
import { SectionHeading } from "./SectionHeading";

export function SharedSection() {
  return (
    <section id="shared" className="border-t border-white/6 py-20">
      <div className="mx-auto max-w-6xl px-5">
        <SectionHeading
          kicker="MCP servers and accounts"
          title="Set it up once, for every agent"
          body="Tools you sign in to once, and more than one login where your work needs it."
        />
        <div className="mt-12 grid gap-5 lg:grid-cols-2">
          <article className="flex flex-col rounded-2xl border border-white/8 bg-card/60 p-5 sm:p-6">
            <h3 className="text-[17px] font-medium tracking-tight">Shared MCP servers</h3>
            <p className="mt-2 text-[13.5px] leading-relaxed text-muted-foreground">
              Add a server once and sign in once. Pick it from the public directory, paste an address or a command, or
              move in the ones your agents already have. Keys stay in files only you can read, not in each agent’s settings.
            </p>
            <div className="mt-auto pt-5">
              <MockSharedServers />
              <p className="mt-3 text-[12px] leading-relaxed text-muted-foreground">
                For every chat agent that takes MCP servers, and for Claude Code and Codex in the terminal.
              </p>
            </div>
          </article>
          <article className="flex flex-col rounded-2xl border border-white/8 bg-card/60 p-5 sm:p-6">
            <h3 className="text-[17px] font-medium tracking-tight">Several accounts side by side</h3>
            <p className="mt-2 text-[13.5px] leading-relaxed text-muted-foreground">
              Keep a work and a personal login signed in at the same time, and pick one for each session. They share your
              setup and conversations. Qterm never switches accounts on its own.
            </p>
            <div className="mt-auto pt-5">
              <MockAccounts />
              <p className="mt-3 text-[12px] leading-relaxed text-muted-foreground">For Claude Code and Codex.</p>
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}
