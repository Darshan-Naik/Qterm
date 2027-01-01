import { useLayoutEffect, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { CodeHead } from "./CodeHead";

type Head = { host: HTMLElement; lang: string; code: string };

/** Gives the code blocks of rendered markdown their heads. content changes when it is drawn anew. */
export function useCodeHeads(ref: RefObject<HTMLElement | null>, content: unknown) {
  const [heads, setHeads] = useState<Head[]>([]);

  useLayoutEffect(() => {
    const blocks = [...(ref.current?.querySelectorAll<HTMLElement>("pre > code") ?? [])];
    setHeads(
      blocks.map((code) => {
        const pre = code.parentElement!;
        // React runs an effect twice in development.
        if (!pre.previousElementSibling?.classList.contains("code-head")) {
          const box = document.createElement("div");
          const host = document.createElement("div");
          box.className = "code-block";
          host.className = "code-head";
          pre.replaceWith(box);
          box.append(host, pre);
        }
        return {
          host: pre.previousElementSibling as HTMLElement,
          lang: /^language-(\S+)/.exec(code.className)?.[1] ?? "",
          code: (code.textContent ?? "").replace(/\n$/, ""),
        };
      })
    );
  }, [ref, content]);

  return heads.map(({ host, lang, code }, i) => createPortal(<CodeHead lang={lang} code={code} />, host, String(i)));
}
