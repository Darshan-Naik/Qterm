import type { ReactNode } from "react";
import type { Token, Tokens } from "marked";
import { decodeEntities } from "@/lib/inlineMarkdown";

/** What differs between places that show text: what its code, links and pictures do there. */
export type InlineParts = {
  code: (text: string) => ReactNode;
  link: (href: string, children: ReactNode) => ReactNode;
  image: (href: string, alt: string) => ReactNode;
  html: (raw: string) => ReactNode;
};

/** The text of a block as elements, never as HTML. */
export function InlineTokens({ tokens, parts }: { tokens: readonly Token[] | undefined; parts: InlineParts }) {
  return <>{tokens?.map((token, i) => <InlineToken key={i} token={token} parts={parts} />)}</>;
}

function InlineToken({ token, parts }: { token: Token; parts: InlineParts }) {
  const inner = "tokens" in token && token.tokens ? <InlineTokens tokens={token.tokens} parts={parts} /> : null;
  switch (token.type) {
    case "strong":
      return <strong className="font-semibold text-foreground">{inner}</strong>;
    case "em":
      return <em>{inner}</em>;
    case "del":
      return <del className="text-muted-foreground">{inner}</del>;
    case "codespan":
      return parts.code((token as Tokens.Codespan).text);
    case "br":
      return <br />;
    case "link":
      return parts.link((token as Tokens.Link).href, inner);
    case "image":
      return parts.image((token as Tokens.Image).href, (token as Tokens.Image).text);
    case "checkbox":
      return null;
    case "html":
      return parts.html(token.raw);
    default:
      return inner ?? <>{decodeEntities("text" in token ? String(token.text) : token.raw)}</>;
  }
}
