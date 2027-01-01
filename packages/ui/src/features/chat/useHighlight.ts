import { useEffect, useState } from "react";
import { useActiveEditorTheme } from "@/features/extensions/themes";
import { getCachedHighlight, highlightCode, type HighlightLine } from "./codeHighlight";
import { useIsDark } from "./markdown/useIsDark";

/** A block of code's coloured lines, or null until its language is loaded (or when it has none). */
export function useHighlight(code: string, lang: string): HighlightLine[] | null {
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

  return tokens;
}
