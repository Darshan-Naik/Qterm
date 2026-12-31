import { memo } from "react";
import { CodeHead } from "@/components/markdown/CodeHead";
import { HighlightedLine } from "../HighlightedLine";
import { useHighlight } from "../useHighlight";

/** A block of code, coloured once its language is loaded, with a copy button. */
export const CodeBlock = memo(function CodeBlock({ lang, code }: { lang: string; code: string }) {
  const tokens = useHighlight(code, lang);

  return (
    <div className="my-2 overflow-hidden rounded-md border border-border/60 bg-muted/60">
      <CodeHead lang={lang} code={code} />
      <pre className="max-h-[28rem] overflow-auto px-3 py-2.5 font-mono text-xs leading-relaxed text-foreground/90">
        {tokens ? (
          <code>
            {tokens.map((line, lineIdx) => (
              <span key={lineIdx} className="block">
                <HighlightedLine line={line} />
              </span>
            ))}
          </code>
        ) : (
          <code>{code}</code>
        )}
      </pre>
    </div>
  );
});
