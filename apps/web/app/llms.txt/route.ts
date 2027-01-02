import { HOME_FAQ } from "@/lib/faq";
import { ALL_PROVIDERS, PROVIDER_COUNT, type ProviderMode } from "@/lib/providers";
import { absUrl } from "@/lib/seo";
import { FEATURES, INSTALL_COMMAND, INSTALL_COMMAND_WINDOWS, MACHINE_POINTS, SITE } from "@/lib/site";

export const dynamic = "force-static";

function names(mode: ProviderMode) {
  const list = ALL_PROVIDERS.filter((provider) => provider.mode === mode);
  return { count: list.length, text: list.map((provider) => provider.name).join(", ") };
}

/** /llms.txt, written from the same copy as the pages so it can't fall behind. */
export function GET() {
  const chat = names("chat");
  const terminal = names("terminal");
  const lines = [
    `# ${SITE.name}`,
    "",
    `> ${SITE.seoDescription}`,
    "",
    "## Other computers",
    ...MACHINE_POINTS.map((point) => `- ${point.title}: ${point.body}`),
    "",
    "## Features",
    ...FEATURES.map((feature) => `- ${feature.title}: ${feature.body}`),
    "",
    `## Supported agents (${PROVIDER_COUNT})`,
    `- Chat and terminal (${chat.count}): ${chat.text}`,
    `- Terminal only (${terminal.count}): ${terminal.text}`,
    "",
    "## Questions",
    ...HOME_FAQ.flatMap((item) => [`### ${item.question}`, item.answer, ""]),
    "## Links",
    `- Home: ${absUrl("/")}`,
    `- Agent harness: ${absUrl("/agent-terminal")}`,
    `- Contributors: ${absUrl("/contributors")}`,
    `- Download: ${absUrl("/#download")}`,
    `- Install (macOS & Linux): ${INSTALL_COMMAND}`,
    `- Install (Windows PowerShell): ${INSTALL_COMMAND_WINDOWS}`,
    `- GitHub: ${SITE.github}`,
    "",
  ];
  return new Response(lines.join("\n"), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
