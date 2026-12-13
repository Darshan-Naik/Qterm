/**
 * GitHub bodies carry template comments, light HTML and task lists that the
 * chat renderer doesn't know. Reduce them to plain markdown it does.
 */
export function tidyGitHubMarkdown(source: string): string {
  return source
    .replace(/\r\n/g, "\n")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/?(details|summary|sub|sup|p|div|span|kbd|b|i|em|strong)(\s[^>]*)?>/gi, "")
    .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_m, alt: string, url: string) => `[${alt || "image"}](${url})`)
    .replace(/^(\s*[-*+]\s+)\[ \]\s+/gm, "$1☐ ")
    .replace(/^(\s*[-*+]\s+)\[[xX]\]\s+/gm, "$1☑ ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
