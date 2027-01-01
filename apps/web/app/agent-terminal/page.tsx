import type { Metadata } from "next";
import { JsonLd } from "@/components/JsonLd";
import { PageHero } from "@/components/PageHero";
import { PageCta } from "@/components/PageCta";
import { FaqSection } from "@/components/FaqSection";
import { RelatedLinks } from "@/components/RelatedLinks";
import { AGENT_TERMINAL_FAQ } from "@/lib/faq";
import { CHAT_PROVIDER_COUNT, PROVIDER_COUNT, TERMINAL_PROVIDER_COUNT } from "@/lib/providers";
import { articleLd, breadcrumbLd, faqPageLd, pageMeta } from "@/lib/seo";
import { SITE } from "@/lib/site";

const title = "Native AI Agent Harness for Mac";
const description = `Qterm ${SITE.version} is a Mac app that holds everything around your coding agents: ${PROVIDER_COUNT} of them, on this Mac or on your other computers over SSH, with worktrees, review, a browser and shared MCP servers.`;
const path = "/agent-terminal";
const crumbs = [
  { href: "/", label: "Qterm" },
  { href: path, label: "Agent harness" },
];

export const metadata: Metadata = pageMeta({ title, description, path, type: "article", siteImage: true });

const SUBHEAD = "pt-4 text-[22px] font-semibold tracking-tight text-foreground";

export default function AgentTerminalPage() {
  return (
    <main>
      <JsonLd data={breadcrumbLd(crumbs.map((c) => ({ name: c.label, path: c.href })))} />
      <JsonLd data={faqPageLd(AGENT_TERMINAL_FAQ)} />
      <JsonLd data={articleLd({ title, description, path })} />
      <PageHero
        kicker={`Qterm ${SITE.version}`}
        title="Native AI agent harness for Mac"
        body={description}
        crumbs={crumbs}
      />
      <article className="mx-auto max-w-3xl space-y-6 px-5 pb-12 text-[15px] leading-relaxed text-muted-foreground">
        <p>
          An <strong className="font-medium text-foreground">agent harness</strong> is what surrounds a coding
          agent: the project it works in, the way you talk to it, the tools it can reach, and the way you check
          what it did. Agents such as Claude Code, Codex, Gemini CLI, Cursor, OpenCode and GitHub Copilot bring
          the model. Qterm brings the rest.
        </p>
        <h2 className={SUBHEAD}>Start a task, then talk to it</h2>
        <p>
          Start a session from a new tab, in a project folder or in a fresh git worktree. Use the agent&apos;s
          own terminal, or a chat view where you can queue messages, steer a running turn with agents that
          allow it, ask a /btw side question, or hand the work to another agent. Each agent remembers the mode,
          model and effort you chose last.
        </p>
        <p>
          New chats start with full access: the agent edits files and runs commands without asking. Pick
          another mode in the chat box when you want to be asked.
        </p>
        <h2 className={SUBHEAD}>Set up once</h2>
        <p>
          Add an MCP server once and sign in once, and every agent that takes it has it. Install and update
          agent CLIs and their plugins from the app. With Claude Code and Codex you can keep several accounts
          and pick one for each session.
        </p>
        <h2 className={SUBHEAD}>Run it where the code is</h2>
        <p>
          Add a Linux box or another Mac and Qterm runs sessions there over your own SSH. Nothing of ours sits
          in between. Agents there keep working when your Mac sleeps, and a dev server running there opens at
          localhost here.
        </p>
        <h2 className={SUBHEAD}>Check the work</h2>
        <p>
          The MacBook notch shows which agent is working and which is waiting, and takes your reply. Read
          changes with diagnostics and blame, leave notes on lines and send them back. Open a pull request, or
          the page the agent built, beside its chat, with the Network and Console logs.
        </p>
      </article>
      <PageCta />
      <FaqSection items={AGENT_TERMINAL_FAQ} title="Agent harness FAQ" />
      <RelatedLinks
        items={[
          {
            href: "/#machines",
            label: "Machines",
            body: "Sessions on your other computers, over your own SSH.",
          },
          {
            href: "/#providers",
            label: `${PROVIDER_COUNT} agents`,
            body: `${CHAT_PROVIDER_COUNT} with chat and terminal, ${TERMINAL_PROVIDER_COUNT} in the terminal.`,
          },
          {
            href: "/#features",
            label: "Features",
            body: "Review, worktrees, browser, notch replies, themes and extensions.",
          },
          {
            href: "/#download",
            label: "Download",
            body: `Get Qterm ${SITE.version} for Apple Silicon Macs.`,
          },
        ]}
      />
    </main>
  );
}
