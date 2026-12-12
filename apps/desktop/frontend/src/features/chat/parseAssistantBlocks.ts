/** Split assistant markdown into text / shell / mermaid / chart segments. */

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
      const closed = i < lines.length && lines[i].startsWith("```");
      if (closed) i += 1;

      const body = code.join("\n");
      if (closed && SHELL_LANGS.has(lang)) {
        flushText();
        out.push({ type: "shell", language: lang || "shell", code: body });
      } else if (closed && lang === "mermaid") {
        flushText();
        out.push({ type: "mermaid", code: body });
      } else if (closed && (lang === "chart" || lang === "chartjs")) {
        flushText();
        out.push({ type: "chart", code: body });
      } else {
        // Keep standard code blocks (and still-streaming fences) inside markdown text so ChatMarkdown renders them cleanly.
        textBuf.push("```" + lang, body, ...(closed ? ["```"] : []));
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
