// The blame note's hover: the whole commit and the pull request it came in
// with. Pure, so the markdown is testable away from Monaco.

export type BlameHoverCommit = {
  hash: string;
  author: string;
  email?: string;
  when: string;
  subject: string;
  body?: string;
  url?: string;
};

export type BlameHoverPR = { number: number; title: string; url: string; state: string };

const MD_SPECIAL = /[\\`*_{}[\]()#+\-.!|<>~]/g;

export function escapeMarkdown(text: string): string {
  return text.replace(MD_SPECIAL, (c) => `\\${c}`);
}

/** Single newlines stay line breaks; blank lines stay paragraphs. */
function paragraph(text: string): string {
  return text
    .split(/\n{2,}/)
    .map((p) => p.split("\n").map(escapeMarkdown).join("  \n"))
    .join("\n\n");
}

/**
 * pr: undefined while it hasn't been looked up, null when there is none.
 */
export function blameHoverMarkdown(commit: BlameHoverCommit, pr: BlameHoverPR | null | undefined): string {
  const who = commit.email
    ? `**${escapeMarkdown(commit.author)}** ${escapeMarkdown(`<${commit.email}>`)}`
    : `**${escapeMarkdown(commit.author)}**`;
  const parts = [`${who} · ${escapeMarkdown(commit.when)}`, `**${escapeMarkdown(commit.subject)}**`];
  const body = commit.body?.trim();
  if (body) parts.push(paragraph(body));
  const short = commit.hash.slice(0, 7);
  const links = [commit.url ? `[${short}](${commit.url})` : `\`${short}\``];
  if (pr) {
    const label = `#${pr.number} ${escapeMarkdown(pr.title)}`;
    links.push(`${pr.url ? `[${label}](${pr.url})` : label} · ${escapeMarkdown(pr.state)}`);
  }
  parts.push(links.join(" · "));
  return parts.join("\n\n");
}
