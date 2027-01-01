import type { Token } from "marked";
import { InlineTokens, type InlineParts } from "@/components/markdown/InlineTokens";
import { htmlText } from "@/lib/inlineMarkdown";
import { ChatMedia } from "../ChatMedia";
import { embedOf } from "../embeds";
import { InlineCode } from "./InlineCode";
import { MarkdownLink } from "./MarkdownLink";

const CHAT_PARTS: InlineParts = {
  code: (text) => <InlineCode text={text} />,
  link: (href, children) => <MarkdownLink href={href}>{children}</MarkdownLink>,
  image: (href, alt) => <ChatMedia embed={embedOf(href)} alt={alt} inline />,
  html: (raw) => {
    const text = htmlText(raw);
    return text === "\n" ? <br /> : text;
  },
};

/** The text of a block in a reply: emphasis, code, links and what it embeds. */
export function MarkdownInline({ tokens }: { tokens: Token[] | undefined }) {
  return <InlineTokens tokens={tokens} parts={CHAT_PARTS} />;
}
