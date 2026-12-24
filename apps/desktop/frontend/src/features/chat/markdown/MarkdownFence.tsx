import { useMemo } from "react";
import type { Tokens } from "marked";
import { ExtensionChatBlock } from "@/features/extensions";
import { ChatChartCard } from "../ChatChartCard";
import { ChatMermaidCard } from "../ChatMermaidCard";
import { ChatShellCard } from "../ChatShellCard";
import { useChatTimeline } from "../chatTimelineContext";
import { CodeBlock } from "./CodeBlock";
import { fenceKind, fenceLanguage } from "./markdownTokens";
import { useMarkdownCards } from "./markdownCards";

/** A fenced block: drawn by the card for its language in a reply, else shown as code. */
export function MarkdownFence({ token, path }: { token: Tokens.Code; path: string }) {
  const { disabled, onRunShell, extensionBlocks } = useChatTimeline();
  const owner = useMarkdownCards();
  const languages = useMemo(() => new Set(extensionBlocks.map((b) => b.language.toLowerCase())), [extensionBlocks]);
  const lang = fenceLanguage(token);
  const kind = owner === null ? "code" : fenceKind(token, languages);
  const id = `${owner}-${kind}-${path}`;

  switch (kind) {
    case "extension": {
      const ext = extensionBlocks.find((b) => b.language.toLowerCase() === lang)!;
      return (
        <ExtensionChatBlock
          extensionId={ext.extensionId}
          language={lang}
          entry={ext.entry}
          height={ext.height}
          code={token.text}
        />
      );
    }
    case "shell":
      return (
        <ChatShellCard
          item={{ kind: "shell", id, name: "Shell", language: lang, code: token.text, status: "pending" }}
          disabled={disabled}
          onRun={onRunShell}
        />
      );
    case "mermaid":
      return <ChatMermaidCard item={{ kind: "mermaid", id, name: "Diagram", code: token.text }} />;
    case "chart":
      return <ChatChartCard name="Chart" code={token.text} />;
    default:
      return <CodeBlock lang={(token.lang ?? "").trim().split(/\s+/)[0]} code={token.text} />;
  }
}
