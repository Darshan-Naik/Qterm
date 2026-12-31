import { Fragment } from "react";
import { HighlightedLine } from "./HighlightedLine";
import { useHighlight } from "./useHighlight";

/** Code in its language's colours, once they are loaded: plain until then. For inside a `pre`. */
export function HighlightedCode({ code, lang }: { code: string; lang: string }) {
  const lines = useHighlight(code, lang);
  if (!lines) return code;
  return lines.map((line, i) => (
    <Fragment key={i}>
      {i > 0 ? "\n" : null}
      {line.length > 0 ? <HighlightedLine line={line} /> : null}
    </Fragment>
  ));
}
