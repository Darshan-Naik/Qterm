import type { Metadata } from "next";
import { JsonLd } from "@/components/JsonLd";
import { PageHero } from "@/components/PageHero";
import { PageCta } from "@/components/PageCta";
import { FaqSection } from "@/components/FaqSection";
import { RelatedLinks } from "@/components/RelatedLinks";
import { AGENT_TERMINAL_FAQ } from "@/lib/faq";
import { articleLd, breadcrumbLd, faqPageLd, pageMeta } from "@/lib/seo";

const title = "Native AI Agent Harness for Mac";
const description =
  "Qterm 2.0 is a fast native agent harness for Mac built on Go and Wails v3. Run Claude Code, Codex, Antigravity, Gemini CLI, Cursor, and Grok with chat, live terminals, orchestrators, diff review, and a built-in browser.";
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
        kicker="Qterm 2.0"
        title="Native AI agent harness for Mac"
        body={description}
        crumbs={crumbs}
      />
      <article className="mx-auto max-w-3xl space-y-6 px-5 pb-8 text-[15px] leading-relaxed text-muted-foreground">
        <p>
          An <strong className="font-medium text-foreground">agent harness</strong> is the native workspace
          around your coding agents: projects, isolated git worktrees, dual-mode chat and terminal, inline code
          review, and quiet chrome. Qterm 2.0 brings Claude Code, Codex, Antigravity, Gemini CLI, Cursor, and
          Grok together on Mac.
        </p>
        <p>
          Start a session in chat with inline live shell execution, SVG charts, Mermaid diagrams, and voice
          dictation, or drop straight into a full terminal. Switch models or hand context off to another agent
          mid-conversation without starting over.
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
          Orchestrators, bots, review, and browser in one flow
        </h2>
        <p>
          Orchestrate multi-agent teams on a live Mission Control canvas with message sparks and drag-to-relay.
          Keep standing desktop bots with custom memory and schedules. Review changes with Shiki syntax
          highlighting, right-click blame and file history, line-anchored diff notes, and GitHub Pull Request
          thread queues, alongside a built-in browser with visual annotations and Network and Console
          inspectors.
        </p>
      </article>
      <PageCta />
      <FaqSection items={AGENT_TERMINAL_FAQ} title="Agent harness FAQ" />
      <RelatedLinks
        items={[
          {
            href: "/#features",
            label: "Features",
            body: "Worktrees, chat handoff, live orchestrators, review, browser, and extensions.",
          },
          {
            href: "/#workspace",
            label: "Workspace",
            body: "Standing bots, inline diff notes, voice dictation, and Quick Entry.",
          },
          {
            href: "/#download",
            label: "Download",
            body: "Get Qterm 2.0 for Mac on Apple Silicon.",
          },
        ]}
      />
    </main>
  );
}
