/** Split assistant markdown into text / shell / mermaid segments (quality cards, not a dump). */

export type AssistantBlock =
  | { type: "text"; text: string }
  | { type: "shell"; language: string; code: string }
  | { type: "mermaid"; code: string }
  | { type: "chart"; code: string };

const SHELL_LANGS = new Set(["sh", "bash", "zsh", "shell", "console", "terminal", "powershell", "pwsh"]);

export function parseAssistantBlocks(source: string): AssistantBlock[] {
  if (!source) return [];
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const out: AssistantBlock[] = [];
  let i = 0;
  let textBuf: string[] = [];

  const flushText = () => {
    const text = textBuf.join("\n").trim();
    textBuf = [];
    if (text) out.push({ type: "text", text });
  };

  while (i < lines.length) {
    const line = lines[i];
    if (line.startsWith("```")) {
      const lang = line.slice(3).trim().toLowerCase().split(/\s+/)[0] || "";
      const code: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].startsWith("```")) {
        code.push(lines[i]);
        i += 1;
      }
      i += 1;
      flushText();
      const body = code.join("\n");
      if (SHELL_LANGS.has(lang)) {
        out.push({ type: "shell", language: lang || "shell", code: body });
      } else if (lang === "mermaid") {
        out.push({ type: "mermaid", code: body });
      } else if (lang === "chart" || lang === "chartjs") {
        out.push({ type: "chart", code: body });
      } else {
        out.push({
          type: "text",
          text: "```" + (lang ? lang : "") + "\n" + body + "\n```",
        });
      }
      continue;
    }
    textBuf.push(line);
    i += 1;
  }
  flushText();
  return out;
}

export function isShellLanguage(lang?: string) {
  return !!lang && SHELL_LANGS.has(lang.toLowerCase());
}
