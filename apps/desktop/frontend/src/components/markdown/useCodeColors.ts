import { useEffect, useState, type RefObject } from "react";
import { getCachedHighlight, highlightCode, type HighlightLine } from "@/features/chat/codeHighlight";
import { useActiveEditorTheme } from "@/features/extensions/themes";
import { isRootDark, subscribeRootAttrs } from "@/lib/rootAttrs";

const ITALIC = 1;
const BOLD = 2;

function paint(code: HTMLElement, lines: HighlightLine[]) {
  const out = document.createDocumentFragment();
  lines.forEach((line, i) => {
    if (i > 0) out.append("\n");
    for (const token of line) {
      const span = document.createElement("span");
      span.textContent = token.content;
      if (token.color) span.style.color = token.color;
      if (token.fontStyle && token.fontStyle & ITALIC) span.style.fontStyle = "italic";
      if (token.fontStyle && token.fontStyle & BOLD) span.style.fontWeight = "600";
      out.append(span);
    }
  });
  code.replaceChildren(out);
}

/** Colours the code blocks of rendered markdown in place. content changes when it is drawn anew. */
export function useCodeColors(ref: RefObject<HTMLElement | null>, content: unknown) {
  const [dark, setDark] = useState(isRootDark);
  useEffect(() => subscribeRootAttrs(() => setDark(isRootDark())), []);
  const editor = useActiveEditorTheme();

  useEffect(() => {
    let alive = true;
    for (const code of ref.current?.querySelectorAll<HTMLElement>("pre > code[class^='language-']") ?? []) {
      const lang = code.className.slice("language-".length);
      const text = (code.textContent ?? "").replace(/\n$/, "");
      const ready = getCachedHighlight(text, lang, dark, editor);
      if (ready) {
        paint(code, ready);
        continue;
      }
      void highlightCode(text, lang, dark, editor).then((lines) => {
        if (alive && lines) paint(code, lines);
      });
    }
    return () => {
      alive = false;
    };
  }, [ref, content, dark, editor]);
}
