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
const description = `Qterm ${SITE.version} is a fast native agent harness for Mac built on Go and Wails v3. Run ${PROVIDER_COUNT} coding agents (${CHAT_PROVIDER_COUNT} in chat and terminal plus ${TERMINAL_PROVIDER_COUNT} terminal CLIs) with MacBook notch replies, live team graphs, LSP diff review, and a built-in browser.`;
const path = "/agent-terminal";
const crumbs = [
  { href: "/", label: "Qterm" },
  { href: path, label: "Agent harness" },
];

export const metadata: Metadata = pageMeta({ title, description, path, type: "article" });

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
      <article className="mx-auto max-w-3xl space-y-6 px-5 pb-8 text-[15px] leading-relaxed text-muted-foreground">
        <p>
          An <strong className="font-medium text-foreground">agent harness</strong> is the native workspace
          around your coding agents: projects, isolated git worktrees, dual-mode chat and terminal, live usage
          tracking, inline code review, and quiet chrome. Qterm {SITE.version} brings {PROVIDER_COUNT} coding
          agents together on Mac, from deep native integrations for Claude Code, Codex, Antigravity, Gemini
          CLI, Cursor, and Grok to ACP chat providers like OpenCode, GitHub Copilot, Pi, Kiro, Kimi, Droid,
          Goose, Cline, and Qwen Code, plus terminal CLIs like Aider, Amp, and Muse Code.
        </p>
        <p>
          Start a session from a unified New tab with dropped files or a fresh worktree. Steer an active turn
          without interrupting, open a /btw side chat for quick questions, attach skills and MCP servers right
          in the composer, or switch providers mid-thread with context handoff. Each agent remembers the mode,
          model, and effort you chose last.
        </p>
        <h2 className="pt-4 text-[22px] font-semibold tracking-tight text-foreground">
          Built on Go and Wails v3, not Electron
        </h2>
        <p>
          Qterm keeps hot paths off the UI thread. PTY streams write straight to xterm, macOS FSEvents and an
          in-process .gitignore matcher keep file and symbol search instantaneous, and native multi-window
          undocking lets you pull sessions, diffs, and browser tabs out without spinning up extra browser
          runtimes.
        </p>
        <h2 className="pt-4 text-[22px] font-semibold tracking-tight text-foreground">
          MacBook notch, orchestrators, LSP review, and browser in one flow
        </h2>
        <p>
          Follow live agent activity around the MacBook notch and reply inline with slash commands, skills,
          MCP servers, and @files from any app. Open multi-agent orchestrator teams and scheduled cron
          automations as workspace tabs, review changes with Shiki highlighting, built-in TypeScript LSP
          diagnostics, inline blame, and GitHub Pull Request queues, and inspect pages an agent opens right
          beside its chat with visual annotations and Network and Console logs.
        </p>
      </article>
      <PageCta />
      <FaqSection items={AGENT_TERMINAL_FAQ} title="Agent harness FAQ" />
      <RelatedLinks
        items={[
          {
            href: "/#providers",
            label: `${PROVIDER_COUNT} Agents`,
            body: `${CHAT_PROVIDER_COUNT} Chat + Terminal providers and ${TERMINAL_PROVIDER_COUNT} terminal CLIs with one-click installs.`,
          },
          {
            href: "/#features",
            label: "Features",
            body: "Notch replies, steering, live usage, orchestrators, LSP review, browser, and themes.",
          },
          {
            href: "/#download",
            label: "Download",
            body: `Get Qterm ${SITE.version} for Mac on Apple Silicon.`,
          },
        ]}
      />
    </main>
  );
}
