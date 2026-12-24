import { memo } from "react";
import type { Token, Tokens } from "marked";
import { htmlText } from "@/lib/inlineMarkdown";
import { cn } from "@/lib/utils";
import { ChatMediaRow } from "../ChatMediaRow";
import { MarkdownFence } from "./MarkdownFence";
import { MarkdownInline } from "./MarkdownInline";
import { MarkdownList } from "./MarkdownList";
import { MarkdownTable } from "./MarkdownTable";
import { mediaRow } from "./markdownTokens";

type MarkdownBlocksProps = {
  tokens: Token[];
  /** Where these are in the reply, for blocks that need a lasting id. */
  path?: string;
  /** In a list with no blank lines between its items: text, not paragraphs. */
  tight?: boolean;
};

export function MarkdownBlocks({ tokens, path = "", tight = false }: MarkdownBlocksProps) {
  // By position: a block keeps its place (and a video plays on) while the
  // reply grows past it.
  return (
    <>
      {tokens.map((token, i) => (
        <MarkdownBlock key={i} token={token} path={path ? `${path}.${i}` : String(i)} tight={tight} />
      ))}
    </>
  );
}

type MarkdownBlockProps = { token: Token; path: string; tight: boolean };

/** Drawn again only when its own text changes: a streaming reply re-draws its last block. */
const MarkdownBlock = memo(
  function MarkdownBlock({ token, path, tight }: MarkdownBlockProps) {
    switch (token.type) {
      case "code":
        return <MarkdownFence token={token as Tokens.Code} path={path} />;
      case "table":
        return <MarkdownTable token={token as Tokens.Table} />;
      case "list":
        return <MarkdownList token={token as Tokens.List} path={path} />;
      case "hr":
        return <hr className="my-3 border-border/60" />;
      case "heading":
        return <Heading token={token as Tokens.Heading} />;
      case "blockquote":
        return (
          <blockquote className="space-y-2 border-l-2 border-border pl-3 text-muted-foreground">
            <MarkdownBlocks tokens={(token as Tokens.Blockquote).tokens} path={path} />
          </blockquote>
        );
      case "html": {
        const text = htmlText(token.raw).trim();
        return text ? <p className="whitespace-pre-wrap break-words">{text}</p> : null;
      }
      case "text":
      case "paragraph": {
        const media = mediaRow(token);
        if (media) return <ChatMediaRow items={media} />;
        const inline = <MarkdownInline tokens={"tokens" in token && token.tokens ? token.tokens : [token]} />;
        return tight ? inline : <p className="break-words">{inline}</p>;
      }
      default:
        return null;
    }
  },
  (a, b) => a.token.type === b.token.type && a.token.raw === b.token.raw && a.path === b.path && a.tight === b.tight
);

function Heading({ token }: { token: Tokens.Heading }) {
  const Tag = token.depth === 1 ? "h2" : token.depth === 2 ? "h3" : "h4";
  return (
    <Tag
      className={cn(
        "pt-1.5 font-semibold tracking-tight text-foreground",
        token.depth === 1 ? "text-[16px]" : token.depth === 2 ? "text-[14.5px]" : "text-[13.5px]"
      )}
    >
      <MarkdownInline tokens={token.tokens} />
    </Tag>
  );
}
