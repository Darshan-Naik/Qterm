import type { Metadata } from "next";
import { JsonLd } from "@/components/JsonLd";
import { PageHero } from "@/components/PageHero";
import { PageCta } from "@/components/PageCta";
import { FaqSection } from "@/components/FaqSection";
import { RelatedLinks } from "@/components/RelatedLinks";
import { AGENT_TERMINAL_FAQ } from "@/lib/faq";
import { articleLd, breadcrumbLd, faqPageLd, pageMeta } from "@/lib/seo";

const title = "Agent Harness for Mac";
const description =
  "Qterm is a fast native agent harness for Mac. Projects and sessions, chat plus terminal, bots and teams, git and files, browser, extensions, and multi-window.";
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
        kicker="Agent harness"
        title="Agent harness"
        body={description}
        crumbs={crumbs}
      />
      <article className="mx-auto max-w-3xl space-y-6 px-5 pb-8 text-[15px] leading-relaxed text-muted-foreground">
        <p>
          An <strong className="font-medium text-foreground">agent harness</strong> is the workspace around
          your agents: projects, sessions, chat, a real terminal, review tools, and calm chrome. Qterm is that
          host on Mac.
        </p>
        <p>
          It is not a terminal-only app. The shell stays first-class, and so do the surfaces you need to steer
          agents, review diffs, open a browser, and extend the workspace.
        </p>
        <h2 className="pt-4 text-[22px] font-semibold tracking-tight text-foreground">
          Fast native workspace
        </h2>
        <p>
          Qterm is built to feel light: typing and PTY stay responsive, the left rail stays projects and
          sessions, and one tools panel opens from the top bar when you need files, git, or extensions.
        </p>
        <h2 className="pt-4 text-[22px] font-semibold tracking-tight text-foreground">What you get</h2>
        <p>
          Projects and sessions with worktrees and bots. Chat plus terminal dual-mode. Teams for parallel
          workers. Git and files in the right panel. Browser in the top bar. Extensions and Wails v3
          multi-window when undocking helps.
        </p>
      </article>
      <PageCta />
      <FaqSection items={AGENT_TERMINAL_FAQ} title="Agent harness FAQ" />
      <RelatedLinks
        items={[
          {
            href: "/#features",
            label: "Features",
            body: "Projects, chat, tools, and multi-window.",
          },
          {
            href: "/#workspace",
            label: "Workspace",
            body: "Bots, git, browser, and extensions.",
          },
          {
            href: "/#download",
            label: "Download",
            body: "Get the latest Mac release.",
          },
        ]}
      />
    </main>
  );
}
