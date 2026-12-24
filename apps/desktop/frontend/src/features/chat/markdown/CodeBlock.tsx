import { memo, useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import { useActiveEditorTheme } from "@/features/extensions/themes";
import { getCachedHighlight, highlightCode, type HighlightLine } from "../codeHighlight";
import { useIsDark } from "./useIsDark";

/** A block of code, coloured once its language is loaded, with a copy button. */
export const CodeBlock = memo(function CodeBlock({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false);
  const dark = useIsDark();
  const editor = useActiveEditorTheme();
  const [tokens, setTokens] = useState<HighlightLine[] | null>(() =>
    getCachedHighlight(code, lang, dark, editor)
  );

  useEffect(() => {
    const cached = getCachedHighlight(code, lang, dark, editor);
    setTokens(cached);
    if (cached || !lang) return;
    let cancelled = false;
    void highlightCode(code, lang, dark, editor).then((result) => {
      if (!cancelled && result) setTokens(result);
    });
    return () => {
      cancelled = true;
    };
  }, [code, lang, dark, editor]);

  const copy = () => {
    void navigator.clipboard?.writeText(code).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    });
  };

  return (
    <div className="my-2 overflow-hidden rounded-md border border-border/60 bg-muted/60">
      <div className="flex items-center justify-between border-b border-border/50 px-3 py-1 text-[11px] text-muted-foreground">
        <span className="font-mono">{lang || "code"}</span>
        <button
          type="button"
          onClick={copy}
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground"
        >
          {copied ? <Check className="size-3 text-emerald-500" /> : <Copy className="size-3" />}
          <span>{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>
      <pre className="max-h-[28rem] overflow-auto px-3 py-2.5 font-mono text-[12px] leading-relaxed text-foreground/90">
        {tokens ? (
          <code>
            {tokens.map((line, lineIdx) => (
              <span key={lineIdx} className="block">
                {line.length === 0 ? (
                  "\n"
                ) : (
                  line.map((tok, tokIdx) => (
                    <span
                      key={tokIdx}
                      style={{
                        color: tok.color,
                        fontStyle: tok.fontStyle && tok.fontStyle & 1 ? "italic" : undefined,
                        fontWeight: tok.fontStyle && tok.fontStyle & 2 ? 600 : undefined,
                        textDecoration: tok.fontStyle && tok.fontStyle & 4 ? "underline" : undefined,
                      }}
                    >
                      {tok.content}
                    </span>
                  ))
                )}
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
