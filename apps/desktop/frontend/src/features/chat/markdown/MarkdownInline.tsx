import type { Token, Tokens } from "marked";
import { ChatMedia } from "../ChatMedia";
import { embedOf } from "../embeds";
import { InlineCode } from "./InlineCode";
import { MarkdownLink } from "./MarkdownLink";
import { decodeEntities, htmlText } from "./markdownTokens";

/** The text of a block: emphasis, code, links and what it embeds. */
export function MarkdownInline({ tokens }: { tokens: Token[] | undefined }) {
  return <>{tokens?.map((token, i) => <InlineToken key={i} token={token} />)}</>;
}

function InlineToken({ token }: { token: Token }) {
  switch (token.type) {
    case "strong":
      return (
        <strong className="font-semibold text-foreground">
          <MarkdownInline tokens={token.tokens} />
        </strong>
      );
    case "em":
      return (
        <em>
          <MarkdownInline tokens={token.tokens} />
        </em>
      );
    case "del":
      return (
        <del className="text-muted-foreground">
          <MarkdownInline tokens={token.tokens} />
        </del>
      );
    case "codespan":
      return <InlineCode text={(token as Tokens.Codespan).text} />;
    case "br":
      return <br />;
    case "link":
      return (
        <MarkdownLink href={(token as Tokens.Link).href}>
          <MarkdownInline tokens={token.tokens} />
        </MarkdownLink>
      );
    case "image": {
      const image = token as Tokens.Image;
      return <ChatMedia embed={embedOf(image.href)} alt={image.text} inline />;
    }
    case "checkbox":
      return null;
    case "html": {
      const text = htmlText(token.raw);
      return text === "\n" ? <br /> : <>{text}</>;
    }
    default:
      if ("tokens" in token && token.tokens) return <MarkdownInline tokens={token.tokens} />;
      return <>{decodeEntities("text" in token ? String(token.text) : token.raw)}</>;
  }
}
